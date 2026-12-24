import { prepareV2, queryV2 } from './v2.mjs';
import { randomBytes, sign, verify, createDecipheriv } from 'node:crypto';

export const nonce = () => randomBytes(16).toString('hex');
export const now = () => Math.floor(Date.now() / 1000);
export function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(new Error('Payment operation rejected'), { status });
}
export function fresh(t) {
  return /^\d{10}$/.test(t) && Math.abs(now() - Number(t)) <= 300;
}
function rsa(c, text) {
  return sign('RSA-SHA256', Buffer.from(text), c.privateKey).toString('base64');
}
export function authenticate(c, headers, raw) {
  const get = (k) => headers.get('wechatpay-' + k);
  const t = get('timestamp'),
    n = get('nonce'),
    sig = get('signature');
  requireThat(
    fresh(t) &&
      n &&
      sig &&
      get('serial') === c.platformId &&
      verify(
        'RSA-SHA256',
        Buffer.from([t, n, raw, ''].join('\n')),
        c.platformKey,
        Buffer.from(sig, 'base64'),
      ),
    401,
  );
}
export function decode(c, headers, raw) {
  authenticate(c, headers, raw);
  const { event_type, resource: r } = JSON.parse(raw);
  requireThat(event_type === 'TRANSACTION.SUCCESS' && r?.algorithm === 'AEAD_AES_256_GCM');
  const b = Buffer.from(r.ciphertext, 'base64');
  const d = createDecipheriv('aes-256-gcm', Buffer.from(c.apiV3), Buffer.from(r.nonce));
  d.setAuthTag(b.subarray(-16));
  d.setAAD(Buffer.from(r.associated_data || ''));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, -16)), d.final()]).toString());
}
async function request(c, path, data) {
  const method = data ? 'POST' : 'GET',
    body = data ? JSON.stringify(data) : '',
    t = String(now()),
    n = nonce();
  const signature = rsa(c, [method, path, t, n, body, ''].join('\n'));
  const authorization =
    'WECHATPAY2-SHA256-RSA2048 mchid="' +
    c.mchid +
    '",nonce_str="' +
    n +
    '",timestamp="' +
    t +
    '",serial_no="' +
    c.serial +
    '",signature="' +
    signature +
    '"';
  const res = await fetch('https://api.mch.weixin.qq.com' + path, {
    method,
    body: body || undefined,
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    headers: {
      authorization,
      'content-type': 'application/json',
      accept: 'application/json',
      'Wechatpay-Serial': c.platformId,
    },
  });
  const raw = await res.text();
  authenticate(c, res.headers, raw);
  if (!res.ok) {
    const err = Object.assign(new Error('WeChat request failed'), { status: 503 });
    if (res.status >= 400 && res.status < 500) err.wxCode = JSON.parse(raw).code;
    throw err;
  }
  return JSON.parse(raw);
}
export const wechat = {
  refund: (c, o, r) =>
    request(c, '/v3/refund/domestic/refunds', {
      transaction_id: o.tx,
      out_refund_no: r.id,
      amount: { refund: r.cents, total: o.cents, currency: 'CNY' },
    }),
  queryRefund: (c, r) => request(c, '/v3/refund/domestic/refunds/' + r.id),
  async prepare(c, o, code) {
    const params = new URLSearchParams({
      appid: c.appid,
      secret: c.appSecret,
      js_code: code,
      grant_type: 'authorization_code',
    });
    const res = await fetch('https://api.weixin.qq.com/sns/jscode2session?' + params, {
      signal: AbortSignal.timeout(4000),
      redirect: 'error',
    });
    const { openid } = await res.json();
    requireThat(res.ok && openid, 422);
    if (o.channel === 'jsapi_v2') return prepareV2(c, o, openid);
    const { prepay_id } = await request(c, '/v3/pay/transactions/jsapi', {
      appid: c.appid,
      mchid: c.mchid,
      description: o.name,
      out_trade_no: o.id,
      notify_url: c.origin + '/api/pay-center/notify/' + o.version,
      time_expire: new Date(o.expires * 1000).toISOString().replace('.000Z', '+00:00'),
      amount: { total: o.cents, currency: 'CNY' },
      payer: { openid },
    });
    requireThat(prepay_id && now() < o.expires, 503);
    const timeStamp = String(now()),
      nonceStr = nonce(),
      pkg = 'prepay_id=' + prepay_id;
    return {
      timeStamp,
      nonceStr,
      package: pkg,
      signType: 'RSA',
      paySign: rsa(c, [c.appid, timeStamp, nonceStr, pkg, ''].join('\n')),
    };
  },
  query: (c, o) =>
    o.channel === 'jsapi_v2'
      ? queryV2(c, o)
      : request(c, '/v3/pay/transactions/out-trade-no/' + o.id + '?mchid=' + c.mchid),
};
