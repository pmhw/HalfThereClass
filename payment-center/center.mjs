import { validateV2, decodeV2 } from './v2.mjs';
import { STAR, initXpay, settings, isVirtual, xpay, prepareVirtual, reconcile } from './xpay.mjs';
import { initRefunds } from './refunds.mjs';
import { postNotification } from './onboarding.mjs';
import { DatabaseSync } from 'node:sqlite';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
  timingSafeEqual,
  createPrivateKey,
  createPublicKey,
} from 'node:crypto';
import { now, nonce, fresh, requireThat as check, decode, wechat } from './wechat.mjs';

const valid = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(x);
const label = (x) => typeof x === 'string' && x.trim() && Buffer.byteLength(x) <= 127;
export function mac(key, ...fields) {
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update([...fields, ''].join('\n'))
    .digest('hex');
}
function validate(c) {
  validateV2(c);
  if (c.mchid) {
    check(/^\d{6,20}$/.test(c.mchid) && /^wx[a-zA-Z0-9]{16}$/.test(c.appid) && label(c.appSecret));
    check(/^https:\/\//.test(c.origin) && new URL(c.origin).origin === c.origin);
    check(Buffer.byteLength(c.apiV3) === 32 && /^[A-Fa-f0-9]+$/.test(c.serial) && valid(c.platformId));
    for (const key of [createPrivateKey(c.privateKey), createPublicKey(c.platformKey)])
      check(key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength >= 2048);
  } else
    check(c.apps.every((a) => !a.enabled || (a.id === STAR && settings(c) && label(settings(c).appSecret))));
  const keys = new Set();
  check(Array.isArray(c.apps));
  for (const a of c.apps) {
    check(
      (a.name === undefined || label(a.name)) &&
        valid(a.id) &&
        typeof a.enabled === 'boolean' &&
        c.apps.filter((b) => b.id === a.id).length === 1,
    );
    for (const key of [a.secret, a.notifySecret]) {
      check(/^[0-9a-f]{64}$/.test(key) && !keys.has(key));
      keys.add(key);
    }
    const u = new URL(a.callback);
    check(
      u.protocol === 'https:' && !u.username && !u.password && !u.hash && !u.search && u.href === a.callback,
    );
    check(Array.isArray(a.products));
    for (const p of a.products) {
      check(
        valid(p.id) &&
          valid(p.type) &&
          label(p.name) &&
          typeof p.enabled === 'boolean' &&
          Number.isSafeInteger(p.cents) &&
          p.cents > 0 &&
          p.cents <= 100000000 &&
          a.products.filter((b) => b.id === p.id).length === 1,
      );
    }
  }
}
export class Center {
  constructor(path, key, gateway = wechat, send = postNotification) {
    check(typeof key === 'string' && /^[a-f0-9]{64}$/.test(key));
    this.key = Buffer.from(key, 'hex');
    this.gateway = gateway;
    this.send = send;
    this.db = new DatabaseSync(path);
    this.db.exec(`
   PRAGMA busy_timeout=5000;
   PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS configs(version INTEGER PRIMARY KEY,iv BLOB,tag BLOB,data BLOB);
   CREATE TABLE IF NOT EXISTS seen(app TEXT,n TEXT,t INTEGER,PRIMARY KEY(app,n));
   CREATE INDEX IF NOT EXISTS nonce_time ON seen(t);
   CREATE TABLE IF NOT EXISTS audit(t INTEGER,event TEXT,ref TEXT);
   CREATE TABLE IF NOT EXISTS orders(
    id TEXT PRIMARY KEY,scene TEXT UNIQUE,app TEXT,ref TEXT,product TEXT,name TEXT,type TEXT,
    cents INTEGER,version INTEGER,expires INTEGER,tx TEXT UNIQUE,paid INTEGER,
    probe INTEGER,attempts INTEGER DEFAULT 0,delivery INTEGER,tries INTEGER DEFAULT 0,
    delivered INTEGER,UNIQUE(app,ref));
   CREATE INDEX IF NOT EXISTS probes ON orders(probe);
   CREATE INDEX IF NOT EXISTS deliveries ON orders(delivery);
  `);
    initRefunds(this);
    initXpay(this);
    this.xpay = xpay;
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args);
  }
  get(sql, ...args) {
    return this.db.prepare(sql).get(...args);
  }
  log(event, ref = '') {
    this.run('INSERT INTO audit VALUES(?,?,?)', now(), event, ref);
    if (/failed|rejected|exhausted/.test(event)) console.error(JSON.stringify({ event, ref }));
  }
  config(version) {
    const r = version
      ? this.get('SELECT * FROM configs WHERE version=?', version)
      : this.get('SELECT * FROM configs ORDER BY version DESC LIMIT 1');
    check(r, 503);
    const d = createDecipheriv('aes-256-gcm', this.key, r.iv);
    d.setAAD(Buffer.from(String(r.version)));
    d.setAuthTag(r.tag);
    const config = JSON.parse(Buffer.concat([d.update(r.data), d.final()]).toString());
    // Materialize the old global setting only for apps present in this snapshot.
    for (const app of config.apps) app.useV2 ??= !!config.useV2;
    delete config.useV2;
    return { ...config, version: r.version };
  }
  configure(c) {
    validate(c);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const version = this.get('SELECT coalesce(max(version),0)+1 AS v FROM configs').v;
      if (version > 1) {
        const old = this.config();
        check(old.appid === c.appid && (!old.mchid || old.mchid === c.mchid));
        check(c.version === old.version, 409);
        // Keep historical app IDs reserved even after disabling them.
        check(old.apps.every((a) => c.apps.some((b) => a.id === b.id)));
      }
      const iv = randomBytes(12),
        e = createCipheriv('aes-256-gcm', this.key, iv);
      e.setAAD(Buffer.from(String(version)));
      const bytes = Buffer.concat([e.update(JSON.stringify(c)), e.final()]);
      this.run('INSERT INTO configs VALUES(?,?,?,?)', version, iv, e.getAuthTag(), bytes);
      this.log('config.applied', String(version));
      this.db.exec('COMMIT');
      return version;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
  business(path, headers, raw) {
    const c = this.config(),
      id = headers.get('x-app'),
      t = headers.get('x-time'),
      n = headers.get('x-nonce'),
      sig = headers.get('x-signature');
    const a = c.apps.find((x) => x.id === id);
    check(
      (a?.enabled || a?.id === STAR) &&
        fresh(t) &&
        /^[a-f0-9]{32}$/.test(n) &&
        /^[a-f0-9]{64}$/.test(sig) &&
        timingSafeEqual(Buffer.from(sig), Buffer.from(mac(a.secret, 'POST', path, id, t, n, raw))),
      401,
    );
    this.run('DELETE FROM seen WHERE t<?', now() - 300);
    check(this.run('INSERT OR IGNORE INTO seen VALUES(?,?,?)', id, n, Number(t)).changes, 409);
    const { ref, product, cents, sku } = JSON.parse(raw);
    check(valid(ref));
    if (path === '/api/pay-center/create') {
      check(a.enabled, 423);
      const p = a.products.find((x) => x.id === product && x.enabled);
      check(p, 404);
      // XBoard determines the payable amount after coupons, credit and handling fees.
      const dynamic = id === 'xingqiuyun' && p.type === 'xboard';
      if (dynamic) check(Number.isSafeInteger(cents) && cents > 0 && cents <= p.cents, 422);
      else if (cents !== undefined) check(cents === p.cents, 422);
      const virtual = id === STAR && !a.useV2;
      if (id === STAR && a.useV2)
        check(dynamic && typeof sku === 'string' && /^[1-9]\d{0,14}:[A-Za-z0-9_-]{1,48}$/.test(sku), 422);
      const x = settings(c);
      const item = virtual && x?.goods.find((g) => g.sku === sku);
      if (virtual) {
        check(dynamic && x?.enabled && item && cents <= item.price, 422);
        check(x.env === 0 || process.env.PAY_CENTER_XPAY_SANDBOX === '1', 403);
      }
      this.run(
        `INSERT INTO orders(id,scene,app,ref,product,name,type,cents,version,expires,channel,sku,xenv)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(app,ref) DO NOTHING`,
        nonce(),
        'p' + nonce().slice(1),
        id,
        ref,
        p.id,
        virtual ? item.name : p.name,
        p.type,
        dynamic ? cents : p.cents,
        c.version,
        now() + 600,
        a.useV2 ? 'jsapi_v2' : virtual ? 'xpay' : 'jsapi',
        id === STAR ? sku : null,
        virtual ? x.env : null,
      );
    }
    const o = this.get('SELECT * FROM orders WHERE app=? AND ref=?', id, ref);
    check(o, 404);
    if (path.endsWith('/create'))
      check(o.product === product && (id !== 'xingqiuyun' || (o.cents === cents && o.sku === sku)), 409);
    this.log(path.endsWith('/create') ? 'order.create' : 'order.query', o.id);
    return {
      id: o.id,
      channel: o.channel,
      ref,
      product: o.product,
      cents: o.cents,
      expires: o.expires,
      paid: !!o.tx,
      transaction: o.tx,
      scene: o.scene,
      page: 'pages/xqpay/index',
    };
  }
  async checkout({ scene, code }, prepare) {
    check(typeof scene === 'string' && /^p[0-9a-f]{31}$/.test(scene), 422);
    const o = this.get('SELECT * FROM orders WHERE scene=?', scene);
    check(o, 404);
    check(o.tx || o.expires > now(), 410);
    const result = {
      channel: o.channel,
      sandbox: o.xenv === 1,
      name: o.name,
      amount: (o.cents / 100).toFixed(2),
      paid: !!o.tx,
    };
    if (!prepare) return result;
    check(!o.tx, 409);
    check(typeof code === 'string' && code.length > 0 && code.length <= 256, 422);
    const app = this.config().apps.find((a) => a.id === o.app);
    check(app?.enabled && app.products.some((p) => p.id === o.product && p.enabled), 403);
    if (isVirtual(o)) {
      check(o.xenv === 0 || process.env.PAY_CENTER_XPAY_SANDBOX === '1', 403);
      result.payment = await prepareVirtual(this, o, code);
      return result;
    }
    check(o.app !== STAR || o.channel === 'jsapi_v2', 409);
    this.run('UPDATE orders SET probe=coalesce(probe,?) WHERE id=? AND tx IS NULL', now() + 15, o.id);
    this.log('payment.prepare', o.id);
    result.payment = await this.gateway.prepare(this.config(o.version), o, code);
    check(!this.get('SELECT tx FROM orders WHERE id=?', o.id).tx && now() < o.expires, 409);
    return result;
  }
  notify(version, headers, raw, v2 = false) {
    const c = this.config(version);
    const data = v2 ? decodeV2(c, raw) : decode(c, headers, raw);
    check(typeof data.out_trade_no === 'string');
    const o = this.get('SELECT * FROM orders WHERE id=? AND version=?', data.out_trade_no, version);
    check(o, 404);
    check(o.channel === (v2 ? 'jsapi_v2' : 'jsapi'), 409);
    this.settle(o, data);
  }
  settle(o, data) {
    const c = this.config(o.version);
    check(
      !isVirtual(o) &&
        data.trade_state === 'SUCCESS' &&
        data.trade_type === 'JSAPI' &&
        data.appid === c.appid &&
        data.mchid === c.mchid &&
        data.out_trade_no === o.id &&
        data.amount?.total === o.cents &&
        data.amount.currency === 'CNY' &&
        typeof data.transaction_id === 'string' &&
        /^\d{1,32}$/.test(data.transaction_id),
      409,
    );
    const changed = this.run(
      'UPDATE orders SET tx=?,paid=?,probe=NULL,delivery=? WHERE id=? AND tx IS NULL',
      data.transaction_id,
      now(),
      now(),
      o.id,
    ).changes;
    if (!changed) check(this.get('SELECT tx FROM orders WHERE id=?', o.id).tx === data.transaction_id, 409);
    this.log(changed ? 'payment.confirmed' : 'payment.duplicate', o.id);
  }
  async deliver(o, c) {
    const a = c.apps.find((x) => x.id === o.app);
    check(
      this.config().apps.some((x) => x.id === o.app && x.callback === a.callback),
      403,
    );
    check(!isVirtual(o) || (o.xenv === 0 && o.leftFee === o.cents), 409);
    const body = JSON.stringify({
      ...(o.channel === 'jsapi' ? {} : { channel: o.channel, sku: o.sku ?? undefined }),
      event: 'paid',
      id: o.id,
      app: o.app,
      ref: o.ref,
      product: o.product,
      type: o.type,
      cents: o.cents,
      transaction: o.tx,
      paidAt: o.paid,
    });
    const t = String(now()),
      n = nonce();
    const response = await this.send(a.callback, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
      body,
      headers: {
        'content-type': 'application/json',
        'x-time': t,
        'x-nonce': n,
        'x-app': o.app,
        'x-version': String(o.version),
        'x-signature': mac(a.notifySecret, 'paid', o.app, String(o.version), t, n, body),
      },
    });
    check(response.ok, 503);
    const reply = await response.json();
    if (isVirtual(o) && reply.pending === o.id && o.tries < 12) {
      this.run('UPDATE orders SET delivery=? WHERE id=? AND delivered IS NULL', now() + 3, o.id);
      return;
    }
    check(reply.ack === o.id, 503);
    this.run(
      'UPDATE orders SET delivery=NULL,delivered=?,provide=? WHERE id=?',
      now(),
      isVirtual(o) ? now() + 20 : null,
      o.id,
    );
    this.log('delivery.success', o.id);
  }
  async work(kind) {
    check(['probe', 'delivery'].includes(kind));
    const query = kind === 'probe',
      count = query ? 'attempts' : 'tries';
    const o = this.get(
      `UPDATE orders SET ${kind}=?,${count}=${count}+1 WHERE id=(
   SELECT id FROM orders WHERE ${kind}<=? ORDER BY ${kind} LIMIT 1) RETURNING *`,
      now() + 60,
      now(),
    );
    if (!o) return false;
    try {
      const c = this.config(o.version);
      if (!query) await this.deliver(o, c);
      else if (isVirtual(o)) {
        if (!(await reconcile(this, o))) this.retry(o, kind, count);
      } else {
        const data = await this.gateway.query(c, o);
        if (data.trade_state === 'SUCCESS') this.settle(o, data);
        else if (
          ['CLOSED', 'REVOKED', 'PAYERROR'].includes(data.trade_state) &&
          data.out_trade_no === o.id &&
          data.mchid === c.mchid &&
          data.appid === c.appid
        ) {
          this.run('UPDATE orders SET probe=NULL WHERE id=?', o.id);
          this.log('probe.closed', o.id);
        } else {
          check(['NOTPAY', 'USERPAYING'].includes(data.trade_state));
          this.retry(o, kind, count);
        }
      }
    } catch {
      this.log(kind + '.failed', o.id);
      this.retry(o, kind, count);
    }
    return true;
  }
  retry(o, kind, count) {
    const query = kind === 'probe';
    const exhausted = query ? now() > o.expires + 86400 : o.tries >= 12;
    const next = exhausted ? null : now() + Math.min(query ? 900 : 3600, 10 * 2 ** Math.min(o[count], 10));
    const r = this.run(
      `UPDATE orders SET ${kind}=? WHERE id=? AND ${count}=? AND ${kind} IS NOT NULL`,
      next,
      o.id,
      o[count],
    );
    if (exhausted && r.changes) this.log(kind + '.exhausted', o.id);
  }
}
