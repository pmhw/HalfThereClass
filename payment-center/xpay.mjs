import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { now, requireThat as check } from './wechat.mjs';

export const STAR = 'xingqiuyun';
export const settings = (c) => c.apps.find((a) => a.id === STAR)?.xpay;
export const isVirtual = (o) => o.channel === 'xpay';
const digest = (key, text) => createHmac('sha256', key).update(text).digest('hex');
const identifier = (value) => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(value);
const secret = (value) => typeof value === 'string' && /^[!-~]{16,128}$/.test(value);

export function initXpay(center) {
  const cols = center.db.prepare('PRAGMA table_info(orders)').all();
  // Existing orders retain their original channel even after changing the app configuration.
  for (const [name, type] of Object.entries({
    channel: "TEXT NOT NULL DEFAULT 'jsapi'",
    sku: 'TEXT',
    payer: 'TEXT',
    xenv: 'INTEGER',
    platform: 'INTEGER',
    provide: 'INTEGER',
    leftFee: 'INTEGER',
  }))
    if (!cols.some((col) => col.name === name))
      center.db.exec('ALTER TABLE orders ADD COLUMN ' + name + ' ' + type);
  center.db.exec('CREATE INDEX IF NOT EXISTS provide_due ON orders(provide)');
}

export function configureXpay(c, app, input) {
  check(app.id === STAR && input && typeof input.enabled === 'boolean' && [0, 1].includes(input.env));
  const old = app.xpay || {};
  const { offerId, env, enabled, goods } = input;
  check(typeof offerId === 'string' && /^[1-9][0-9]{0,31}$/.test(offerId));
  check(!old.offerId || old.offerId === offerId || (!old.enabled && !old.liveKey && !old.sandboxKey), 409);
  check(Array.isArray(goods) && goods.length <= 100);
  const seen = new Set(),
    ids = new Set();
  const rows = goods.map(({ sku, productId, price, name }) => {
    check(typeof sku === 'string' && /^[1-9][0-9]{0,14}:[A-Za-z0-9_-]{1,48}$/.test(sku) && !seen.has(sku));
    check(identifier(productId) && !ids.has(productId));
    check(typeof name === 'string' && name.trim() && Buffer.byteLength(name) <= 127);
    check(Number.isSafeInteger(price) && price > 0 && price <= 100000000);
    seen.add(sku);
    ids.add(productId);
    return { sku, productId, name: name.trim(), price };
  });
  const x = { offerId, env, enabled, goods: rows };
  for (const k of ['liveKey', 'sandboxKey', 'token']) {
    const value = input[k] || old[k];
    if (value) {
      check(k === 'token' ? typeof value === 'string' && /^[a-zA-Z0-9]{3,32}$/.test(value) : secret(value));
      x[k] = value;
    }
  }
  if (input.appSecret) check(secret(input.appSecret));
  x.appSecret = input.appSecret || old.appSecret || c.appSecret;
  check(!x.liveKey || x.liveKey !== x.sandboxKey);
  if (enabled) check(rows.length && x.token && (env ? x.sandboxKey : x.liveKey) && secret(x.appSecret));
  app.xpay = x;
}

export function publicXpay(c) {
  const { offerId, env, enabled, goods, liveKey, sandboxKey, token } = settings(c) || {};
  return {
    offerId,
    env,
    enabled,
    goods,
    liveKey: !!liveKey,
    sandboxKey: !!sandboxKey,
    token: !!token,
    appSecret: !!(settings(c)?.appSecret || c.appSecret),
  };
}

const tokens = new Map();
async function post(path, body) {
  const r = await fetch('https://api.weixin.qq.com/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(5500),
    headers: { 'content-type': 'application/json' },
    body,
  });
  check(r.ok, 503);
  return r.json();
}
async function access(c) {
  const old = tokens.get(c.appid);
  if (old?.until > now()) return old.token;
  const t = await post(
    'cgi-bin/stable_token',
    JSON.stringify({
      grant_type: 'client_credential',
      appid: c.appid,
      secret: settings(c).appSecret,
      force_refresh: false,
    }),
  );
  check(t.access_token && Number.isFinite(t.expires_in), 503);
  tokens.set(c.appid, { token: t.access_token, until: now() + t.expires_in - 180 });
  return t.access_token;
}
const key = (x) => (x.env === 1 ? x.sandboxKey : x.liveKey);
async function api(c, action, data) {
  const x = settings(c),
    path = '/xpay/' + action;
  const body = JSON.stringify({ ...data, env: x.env });
  const params = new URLSearchParams({ access_token: await access(c) });
  if (action !== 'notify_provide_goods') params.set('pay_sig', digest(key(x), path + '&' + body));
  const r = await post(path.slice(1) + '?' + params, body);
  if ([40001, 40014, 42001].includes(r.errcode)) tokens.delete(c.appid);
  check(r.errcode === 0, 503);
  return r;
}

export const xpay = {
  async login(c, code) {
    const query = new URLSearchParams({
      appid: c.appid,
      secret: settings(c).appSecret,
      js_code: code,
      grant_type: 'authorization_code',
    });
    const r = await fetch('https://api.weixin.qq.com/sns/jscode2session?' + query, {
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    const session = await r.json();
    check(r.ok && session.openid && session.session_key, 422);
    return session;
  },
  async query(c, o, id = o.id) {
    const r = await api(c, 'query_order', { openid: o.payer, order_id: id });
    return r.order;
  },
  async provide(c, o) {
    return api(c, 'notify_provide_goods', { order_id: o.id });
  },
  async refund(c, o, r, left) {
    return api(c, 'refund_order', {
      openid: o.payer,
      order_id: o.id,
      refund_order_id: r.id,
      left_fee: left,
      refund_fee: r.cents,
      biz_meta: o.id,
      refund_reason: '0',
      req_from: '3',
    });
  },
};

export async function prepareVirtual(center, o, code) {
  const c = center.config(o.version),
    x = settings(c);
  const active = center.config();
  const current = settings(active);
  check(x?.enabled && current?.enabled && x.env === current.env && o.xenv === x.env && !o.payer, 409);
  const item = x.goods.find((g) => g.sku === o.sku);
  check(
    item &&
      o.cents <= item.price &&
      current.goods.some((g) => g.sku === o.sku && g.price === item.price && g.productId === item.productId),
    409,
  );
  const { openid, session_key } = await center.xpay.login(c, code);
  const signData = JSON.stringify({
    offerId: x.offerId,
    buyQuantity: 1,
    env: x.env,
    currencyType: 'CNY',
    productId: item.productId,
    goodsPrice: item.price,
    ...(o.cents < item.price ? { activitySellingPrice: o.cents } : {}),
    outTradeNo: o.id,
    attach: o.id,
  });
  const payment = {
    mode: 'short_series_goods',
    signData,
    paySig: digest(key(x), 'requestVirtualPayment&' + signData),
    signature: digest(session_key, signData),
  };
  // One signed checkout per order, never rebind to a different scanner.
  const latest = center.config();
  check(
    latest.version === active.version &&
      settings(latest)?.enabled &&
      settings(latest).env === x.env &&
      latest.apps.find((a) => a.id === o.app)?.enabled,
    409,
  );
  check(
    center.run(
      'UPDATE orders SET payer=?,probe=? WHERE id=? AND tx IS NULL AND payer IS NULL AND expires>?',
      openid,
      now() + 8,
      o.id,
      now(),
    ).changes,
    409,
  );
  center.log('xpay.prepare', o.id);
  return payment;
}

export function verifyVirtual(o, d) {
  check(d && d.order_id === o.id && d.env_type === o.xenv + 1 && [0, 7].includes(d.order_type), 409);
  if (![2, 3, 4].includes(d.status)) return false;
  check(d.paid_fee === o.cents && identifier(d.wx_order_id) && (!o.tx || o.tx === d.wx_order_id), 409);
  return true;
}

export async function reconcile(center, o) {
  check(isVirtual(o) && o.payer, 409);
  const d = await center.xpay.query(center.config(o.version), o);
  if (!verifyVirtual(o, d)) {
    if (d.status === 6) center.run('UPDATE orders SET probe=NULL WHERE id=? AND tx IS NULL', o.id);
    return d.status === 6;
  }
  const left = d.left_fee ?? d.paid_fee;
  check(Number.isSafeInteger(left) && left >= 0 && left <= o.cents, 409);
  const changed = center.run(
    'UPDATE orders SET tx=?,paid=?,platform=?,probe=NULL,delivery=?,leftFee=? WHERE id=? AND tx IS NULL',
    d.wx_order_id,
    now(),
    d.order_type,
    o.xenv === 1 || left !== o.cents ? null : now(),
    left,
    o.id,
  ).changes;
  if (changed)
    center.log(o.xenv === 1 ? 'xpay.sandbox' : left !== o.cents ? 'xpay.review' : 'xpay.confirmed', o.id);
  else {
    check(center.get('SELECT tx FROM orders WHERE id=?', o.id).tx === d.wx_order_id, 409);
    center.run('UPDATE orders SET leftFee=min(coalesce(leftFee,cents),?) WHERE id=?', left, o.id);
  }
  return true;
}

export async function provideOne(center) {
  const o = center.get(
    'UPDATE orders SET provide=? WHERE id=(SELECT id FROM orders WHERE provide<=? AND delivered IS NOT NULL ORDER BY provide LIMIT 1) RETURNING *',
    now() + 90,
    now(),
  );
  if (!o) return false;
  try {
    const c = center.config(o.version);
    const d = await center.xpay.query(c, o);
    check(verifyVirtual(o, d), 409);
    if (d.status !== 4) await center.xpay.provide(c, o);
    center.run('UPDATE orders SET provide=NULL WHERE id=?', o.id);
    center.log('xpay.provided', o.id);
  } catch {
    center.log('xpay.provide.failed', o.id);
  }
  return true;
}

// Plain JSON message push. The URL signature does not authenticate the body.
// A notification only triggers an official query; never grant goods on a push alone.
export async function message(center, req, raw) {
  const q = new URL(req.url, 'https://local.invalid').searchParams;
  const { token } = settings(center.config()) || {};
  const ts = q.get('timestamp'),
    nonce = q.get('nonce'),
    signature = q.get('signature');
  check(
    token &&
      nonce &&
      /^\d{10}$/.test(ts) &&
      Math.abs(now() - Number(ts)) <= 300 &&
      /^[a-f0-9]{40}$/.test(signature),
    401,
  );
  const hash = createHash('sha1').update([token, ts, nonce].sort().join('')).digest();
  check(timingSafeEqual(hash, Buffer.from(signature, 'hex')), 401);
  if (req.method === 'GET') {
    check(q.has('echostr'));
    return q.get('echostr');
  }
  const m = JSON.parse(raw);
  const refund = m.Event === 'xpay_refund_notify';
  check(m.MsgType === 'event' && (refund || m.Event === 'xpay_goods_deliver_notify'));
  const o = center.get(
    "SELECT * FROM orders WHERE channel='xpay' AND id=?",
    refund ? m.MchOrderId : m.OutTradeNo,
  );
  check(o?.payer && m.OpenId === o.payer, 409);
  if (!refund) {
    const g = m.GoodsInfo,
      item = settings(center.config(o.version)).goods.find((g) => g.sku === o.sku);
    check(
      m.Env === o.xenv &&
        g?.ProductId === item.productId &&
        g.Quantity === 1 &&
        g.ActualPrice === o.cents &&
        g.OrigPrice === item.price &&
        g.Attach === o.id,
      409,
    );
  }
  if (refund && o.tx) check(m.WxOrderId === o.tx, 409);
  if (!o.tx || refund) check(await reconcile(center, o), 409);
  const paid = center.get('SELECT tx,delivered FROM orders WHERE id=?', o.id);
  check(paid.tx, 409);
  if (refund) {
    check(m.WxOrderId === paid.tx, 409);
    if (typeof m.MchRefundId === 'string')
      center.run(
        "UPDATE refunds SET due=? WHERE orderId=? AND id=? AND state='PROCESSING' AND due>?",
        now(),
        o.id,
        m.MchRefundId,
        now() + 60,
      );
    center.log('xpay.refund.check', o.id);
  } else if (!o.xenv && !paid.delivered) return JSON.stringify({ ErrCode: 1, ErrMsg: 'processing' });
  return JSON.stringify({ ErrCode: 0, ErrMsg: 'success' });
}
