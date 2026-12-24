import { STAR, settings, configureXpay, publicXpay, message, provideOne } from './xpay.mjs';
import { balance, bindOwner, applyRefund, processRefund } from './refunds.mjs';
import { onboard } from './onboarding.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Center } from './center.mjs';
import { requireThat as check, now } from './wechat.mjs';

export function admin(center, input) {
  const { action, version, app, enabled, product, actor, order, offset = 0, pageSize = 25 } = input;
  const month = input.month ?? '';
  check(typeof month === 'string' && (!month || /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)));
  check([10, 25, 50].includes(pageSize));
  check(Number.isSafeInteger(offset) && offset >= 0);
  const c = center.get('SELECT version FROM configs LIMIT 1')
    ? center.config()
    : { version: 0, apps: [], appid: 'wxc86367b49ae26246', origin: 'https://t.wisonenerge.com' };
  if (['add', 'rotate', 'wechat'].includes(action)) {
    const issued = onboard(center, c, input);
    return {
      ...admin(center, { action: 'list', app, actor, pageSize, superAdmin: input.superAdmin }),
      issued,
    };
  }
  const scoped = input.merchant === true && !input.superAdmin;
  if (scoped) {
    check(['list', 'refund'].includes(action), 403);
    const owner = center.get('SELECT app FROM refund_owners WHERE actor=?', actor);
    check(owner && (!app || app === owner.app), 403);
    c.apps = c.apps.filter((x) => x.id === owner.app);
    check(c.apps.length === 1, 403);
  }
  const a = c.apps.find((x) => x.id === app);
  if (action === 'refund' || action === 'bindOwner') {
    check(a && c.version === version, 409);
    if (action === 'refund') applyRefund(center, input);
    else bindOwner(center, input);
  } else if (action !== 'list') {
    check(version === c.version && a, 409);
    if (action === 'merchantV2') {
      check(input.superAdmin === true, 403);
      check(typeof enabled === 'boolean');
      if (enabled) check(c.mchid && c.apiV2 && c.v2Ip, 422);
      if (!enabled && app === STAR && a.enabled) check(a.xpay?.enabled, 422);
      a.useV2 = enabled;
    } else if (action === 'xpay') {
      check(input.superAdmin === true && app === STAR && !a.useV2, 403);
      configureXpay(c, a, input.xpay);
      if (!a.xpay.enabled) a.enabled = false;
    } else if (action === 'toggle') {
      check(
        typeof enabled === 'boolean' &&
          (!enabled || (app === STAR && !a.useV2 ? !!a.xpay?.enabled : !!c.mchid)),
        422,
      );
      a.enabled = enabled;
    } else if (action === 'product') {
      const { id, name, type, cents, enabled } = product;
      if (app === 'xingqiuyun') check(id === 'subscription' && type === 'xboard');
      const old = a.products.find((x) => x.id === id);
      const p = { id, name, type, cents, enabled };
      if (old) Object.assign(old, p);
      else a.products.push(p);
    } else if (action === 'retry') {
      check(
        center.run(
          'UPDATE orders SET delivery=?,tries=0 WHERE id=? AND app=? AND tx IS NOT NULL AND delivered IS NULL AND delivery IS NULL AND coalesce(xenv,0)=0 AND coalesce(leftFee,cents)=cents',
          now(),
          order,
          app,
        ).changes,
        409,
      );
    } else check(false);
    if (action !== 'retry') c.version = center.configure(c);
    center.log(
      'admin.' + action,
      [
        actor,
        app,
        action === 'merchantV2' ? (enabled ? 'on' : 'off') : product?.id || order || '',
        c.version,
      ].join('/'),
    );
  }
  const apps = c.apps.map(({ id, name, enabled, products, useV2 }) => ({
    useV2: !!useV2,
    id,
    name,
    enabled,
    products: scoped
      ? []
      : products.map(({ id, name, type, cents, enabled }) => ({ id, name, type, cents, enabled })),
  }));
  const meta = {
    configured: !!c.mchid,
    ...(input.superAdmin === true
      ? {
          v2Ready: !!(c.mchid && c.apiV2 && c.v2Ip),
          hasV2Key: !!c.apiV2,
          v2Ip: c.v2Ip,
          preview: {
            mchid: c.mchid,
            serial: c.serial,
            platformId: c.platformId,
            appSecret: !!c.appSecret,
            apiV3: !!c.apiV3,
            privateKey: !!c.privateKey,
            platformKey: !!c.platformKey,
          },
        }
      : {}),
    ...(input.superAdmin === true ? { xpay: publicXpay(c) } : {}),
    xpayReady: !!settings(c)?.enabled,
    appid: c.appid,
    mchid: c.mchid ? '****' + c.mchid.slice(-4) : '',
    version: c.version,
    apps,
    manage: input.superAdmin === true,
  };
  if (!apps.length) return meta;
  const selected = a?.id || apps[0].id;
  // Paid orders follow the payment month. Unpaid codes have a fixed 600-second lifetime.
  const where =
    'app=?' + (month ? ' AND coalesce(paid, expires-600) >= ? AND coalesce(paid, expires-600) < ?' : '');
  const args = [selected];
  if (month) {
    const [year, m] = month.split('-').map(Number);
    const start = (index) => Date.UTC(year, index, 1) / 1000 - 8 * 3600;
    args.push(start(m - 1), start(m));
  }
  // Match balance(): provider and local refund amounts may refer to the same refund.
  const stats = center.get(
    `WITH amounts AS (
      SELECT delivered, CASE WHEN tx IS NOT NULL AND coalesce(xenv,0)=0 THEN
        max(0,min(coalesce(leftFee,cents), cents - coalesce(
          (SELECT sum(r.cents) FROM refunds r WHERE r.orderId=orders.id AND r.state='SUCCESS'),0)))
        ELSE 0 END AS net
      FROM orders WHERE ${where}
    ) SELECT count(*) AS total, count(*) FILTER(WHERE net>0) AS paid,
      coalesce(sum(net),0) AS cents, count(*) FILTER(WHERE net>0 AND delivered IS NULL) AS pending FROM amounts`,
    ...args,
  );
  const orders = center.db
    .prepare(
      'SELECT id,ref,name,cents,tx,expires,paid,delivered,delivery,version,channel,xenv,platform,provide,leftFee FROM orders WHERE ' +
        where +
        ' ORDER BY rowid DESC LIMIT ? OFFSET ?',
    )
    .all(...args, pageSize, offset);
  for (const order of orders) Object.assign(order, balance(center, order));
  const events = scoped
    ? []
    : center.db.prepare('SELECT t,event,ref FROM audit ORDER BY rowid DESC LIMIT 30').all();
  return {
    apps,
    selected,
    scoped,
    canRefund: scoped || input.superAdmin === true,
    owner:
      input.superAdmin === true
        ? (center.get('SELECT actor FROM refund_owners WHERE app=?', selected)?.actor ?? null)
        : undefined,
    stats,
    orders,
    events,
    version: c.version,
    ...meta,
    callback: input.superAdmin === true ? (a || c.apps[0]).callback : undefined,
    month,
    offset,
    pageSize,
  };
}
export function server(center, token) {
  check(typeof token === 'string' && /^[0-9a-f]{64}$/.test(token));
  return createServer(async (req, res) => {
    const path = req.url,
      push = path.split('?')[0] === '/api/pay-center/xpay/notify',
      notify = /^\/api\/pay-center\/notify\/(v2\/)?([1-9]\d{0,8})$/.exec(path);
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    try {
      check(req.method === 'POST' || (push && req.method === 'GET'), 405);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        check(size <= 32768, 413);
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      const h = new Headers(req.headers);
      let result;
      if (push) {
        if (req.method === 'GET') res.setHeader('content-type', 'text/plain');
        res.end(await message(center, req, raw));
        return;
      }
      if (path === '/internal/manage') {
        check(h.get('authorization') === 'Bearer ' + token, 401);
        result = admin(center, JSON.parse(raw));
      } else if (notify) {
        center.notify(Number(notify[2]), h, raw, !!notify[1]);
        if (notify[1]) {
          res.setHeader('content-type', 'text/xml; charset=utf-8');
          res.end('<xml><return_code>SUCCESS</return_code><return_msg>OK</return_msg></xml>');
        } else res.writeHead(204).end();
        return;
      } else if (['/api/pay-center/create', '/api/pay-center/query'].includes(path)) {
        result = center.business(path, h, raw);
      } else {
        check(['/api/pay-center/status', '/api/pay-center/prepare'].includes(path), 404);
        result = await center.checkout(JSON.parse(raw), path.endsWith('/prepare'));
      }
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (e) {
      const status = e instanceof SyntaxError ? 400 : e.status || 503;
      if (push) {
        center.log('xpay.push.rejected', String(status));
        res.writeHead(status).end(JSON.stringify({ ErrCode: 1, ErrMsg: 'retry' }));
        return;
      }
      if (notify || path === '/internal/manage' || status === 401 || status >= 500)
        center.log(notify ? 'notify.rejected' : 'request.rejected', String(status));
      if (notify?.[1]) {
        res.setHeader('content-type', 'text/xml; charset=utf-8');
        res.writeHead(status).end('<xml><return_code>FAIL</return_code></xml>');
        return;
      }
      res.writeHead(status).end(JSON.stringify({ ok: false, code: 'FAIL' }));
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.umask(0o077);
  const { PAY_CENTER_DB, PAY_CENTER_KEY, PAY_CENTER_TOKEN } = process.env;
  check(PAY_CENTER_DB);
  const center = new Center(PAY_CENTER_DB, PAY_CENTER_KEY);
  if (process.argv[2]) {
    try {
      const input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
      const command = process.argv[2];
      if (command === 'configure') {
        check(!center.get('SELECT version FROM configs LIMIT 1'));
        console.log('配置版本', center.configure(input));
      } else {
        const config = center.config();
        if (command === 'add-app') {
          config.apps.push(input);
        } else if (command === 'rotate') {
          check(input.version === config.version, 409);
          const app = config.apps.find((a) => a.id === input.id);
          check(app);
          app.secret = input.secret;
          app.notifySecret = input.notifySecret;
        } else if (command === 'update-wechat') {
          check(input.version === config.version, 409);
          for (const field of ['apiV3', 'privateKey', 'serial', 'platformKey', 'platformId', 'appSecret']) {
            if (input[field] !== undefined) config[field] = input[field];
          }
        } else check(false);
        console.log('配置版本', center.configure(config));
      }
    } catch {
      console.error('配置未生效，请核对命令、配置格式、编号、密钥和当前版本');
      process.exitCode = 1;
    }
  } else {
    if (center.get('SELECT version FROM configs LIMIT 1')) center.config();
    server(center, PAY_CENTER_TOKEN).listen(3218, '127.0.0.1');
    for (const kind of ['probe', 'delivery', 'refund', 'provide']) {
      async function tick() {
        let busy = false;
        try {
          busy =
            kind === 'provide'
              ? await provideOne(center)
              : kind === 'refund'
                ? await processRefund(center)
                : await center.work(kind);
        } catch {
          console.error(kind + '.worker.failed');
        }
        setTimeout(tick, busy ? 50 : 2000);
      }
      tick();
    }
  }
}
