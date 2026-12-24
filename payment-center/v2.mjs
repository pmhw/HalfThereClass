import { createHash, timingSafeEqual } from 'node:crypto';
import { isIPv4 } from 'node:net';
import { nonce, now, requireThat as check } from './wechat.mjs';

export function validateV2(c) {
  if (c.useV2 !== undefined) check(typeof c.useV2 === 'boolean');
  if (c.apiV2 !== undefined)
    check(
      typeof c.apiV2 === 'string' &&
        /^[A-Za-z0-9]{32}$/.test(c.apiV2) &&
        ![c.apiV3, c.appSecret].includes(c.apiV2),
    );
  if (c.v2Ip !== undefined) check(isIPv4(c.v2Ip));
  for (const app of c.apps) if (app.useV2 !== undefined) check(typeof app.useV2 === 'boolean');
  if (c.useV2 || c.apps.some((a) => a.useV2)) check(c.mchid && c.apiV2 && c.v2Ip);
}

// WeChat API v2's MD5 signature is used only for the v2 wire protocol.
export function signV2(fields, key) {
  const values = Object.keys(fields)
    .sort()
    .filter((k) => k !== 'sign' && fields[k] !== '');
  const text = values.map((k) => k + '=' + fields[k]).join('&');
  return createHash('md5')
    .update(text + '&key=' + key)
    .digest('hex')
    .toUpperCase();
}

function encode(fields) {
  return (
    '<xml>' +
    Object.entries(fields)
      .map(([k, v]) => {
        const s = String(v);
        check(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s));
        return (
          '<' +
          k +
          '>' +
          s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
          '</' +
          k +
          '>'
        );
      })
      .join('') +
    '</xml>'
  );
}

// Only the flat XML subset emitted by WeChat. No DTD, nested tags or duplicate keys.
function parse(raw) {
  check(Buffer.byteLength(raw) <= 32768);
  const doc = raw.trim().match(/^(?:<\?xml [^<>]*\?>\s*)?<xml>([\s\S]*)<\/xml>$/);
  check(doc);
  const fields = Object.create(null);
  const part = /<([A-Za-z][A-Za-z0-9_]{0,63})>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/\1>\s*/y;
  const body = doc[1].trim();
  while (part.lastIndex < body.length) {
    const m = part.exec(body);
    check(m && !(m[1] in fields) && !m[2]?.includes(']]>'));
    fields[m[1]] =
      m[2] ??
      m[3].replace(
        /&(amp|lt|gt|quot|apos);/g,
        (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[k],
      );
  }
  return fields;
}

function verified(c, raw) {
  check(c.apiV2 && c.apps.some((a) => a.useV2), 403);
  const d = parse(raw);
  check(d.return_code === 'SUCCESS' && d.result_code === 'SUCCESS', 422);
  check(
    (d.sign_type ?? 'MD5') === 'MD5' &&
      /^[A-F0-9]{32}$/.test(d.sign || '') &&
      timingSafeEqual(Buffer.from(d.sign), Buffer.from(signV2(d, c.apiV2))),
    401,
  );
  check(d.appid === c.appid && d.mch_id === c.mchid && d.nonce_str, 409);
  return d;
}

async function post(c, path, input) {
  const fields = { appid: c.appid, mch_id: c.mchid, nonce_str: nonce(), sign_type: 'MD5', ...input };
  const res = await fetch('https://api.mch.weixin.qq.com/pay/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
    headers: { 'content-type': 'text/xml; charset=utf-8' },
    body: encode({ ...fields, sign: signV2(fields, c.apiV2) }),
  });
  check(res.ok, 503);
  return verified(c, await res.text());
}

export async function prepareV2(c, o, openid) {
  const expire = new Date((o.expires + 8 * 3600) * 1000).toISOString().slice(0, 19).replace(/\D/g, '');
  const d = await post(c, 'unifiedorder', {
    body: o.name,
    out_trade_no: o.id,
    total_fee: o.cents,
    fee_type: 'CNY',
    spbill_create_ip: c.v2Ip,
    notify_url: c.origin + '/api/pay-center/notify/v2/' + o.version,
    time_expire: expire,
    trade_type: 'JSAPI',
    openid,
  });
  check(d.trade_type === 'JSAPI' && /^[\w-]{1,64}$/.test(d.prepay_id || '') && now() < o.expires, 503);
  const args = {
    timeStamp: String(now()),
    nonceStr: nonce(),
    package: 'prepay_id=' + d.prepay_id,
    signType: 'MD5',
  };
  return { ...args, paySign: signV2({ appId: c.appid, ...args }, c.apiV2) };
}

function transaction(d, state) {
  check(d.out_trade_no && state, 409);
  if (['SUCCESS', 'REFUND'].includes(state))
    check(/^[1-9]\d{0,9}$/.test(d.total_fee || '') && d.trade_type === 'JSAPI', 409);
  return {
    appid: d.appid,
    mchid: d.mch_id,
    out_trade_no: d.out_trade_no,
    transaction_id: d.transaction_id,
    trade_type: d.trade_type,
    trade_state: state,
    amount: { total: Number(d.total_fee), currency: d.fee_type ?? 'CNY' },
  };
}

export function decodeV2(c, raw) {
  const d = verified(c, raw);
  check(!('trade_state' in d), 409);
  return transaction(d, 'SUCCESS');
}

export async function queryV2(c, o) {
  const d = await post(c, 'orderquery', { out_trade_no: o.id });
  check(d.out_trade_no === o.id, 409);
  return transaction(d, d.trade_state);
}
