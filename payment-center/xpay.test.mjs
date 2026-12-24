import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { Center, mac } from './center.mjs';
import { admin, server } from './server.mjs';
import { processRefund } from './refunds.mjs';
import { message, provideOne, STAR, xpay } from './xpay.mjs';
import { nonce, now } from './wechat.mjs';

const sign = (k, v) => createHmac('sha256', k).update(v).digest('hex');
function setup(t, env = 0) {
  const log = [];
  const center = new Center(':memory:', nonce() + nonce(), {}, async (url, opts) => {
    const body = JSON.parse(opts.body);
    log.push(body);
    return Response.json(log.length === 1 ? { pending: body.id } : { ack: body.id });
  });
  t.after(() => center.db.close());
  const app = {
    id: STAR,
    enabled: false,
    secret: nonce() + nonce(),
    notifySecret: nonce() + nonce(),
    callback: 'https://example.org/hook',
    products: [{ name: '订阅', type: 'xboard', id: 'subscription', cents: 5000, enabled: true }],
  };
  center.configure({ apps: [app], appid: 'wx1234567890123456', origin: 'https://example.org' });
  const goods = [{ name: '流量包', sku: '1:onetime', price: 1500, productId: 'plan1' }];
  const config = {
    goods,
    enabled: true,
    env,
    token: nonce(),
    appSecret: nonce(),
    offerId: '12345',
    liveKey: nonce(),
    sandboxKey: nonce(),
  };
  const manage = (action = 'list', data = {}) =>
    admin(center, {
      app: STAR,
      superAdmin: true,
      actor: 1,
      action,
      version: center.config().version,
      ...data,
    });
  manage('xpay', { xpay: config });
  manage('toggle', { enabled: true });
  const create = (patch = {}, action = 'create') => {
    const path = '/api/pay-center/' + action,
      raw = JSON.stringify({ ref: 'R1', sku: '1:onetime', cents: 1200, product: 'subscription', ...patch });
    const ts = String(now()),
      n = nonce();
    return center.business(
      path,
      new Headers({
        'x-app': STAR,
        'x-time': ts,
        'x-nonce': n,
        'x-signature': mac(app.secret, 'POST', path, STAR, ts, n, raw),
      }),
      raw,
    );
  };
  const get = (id) => center.get('SELECT * FROM orders WHERE id=?', id);
  const query = {
    order_type: 0,
    paid_fee: 1200,
    status: 2,
    wx_order_id: 'wx123',
    env_type: env + 1,
    left_fee: 1200,
  };
  const session = nonce();
  let provided = 0;
  center.xpay = {
    login: async () => ({ openid: 'user', session_key: session }),
    query: async (c, o, id) =>
      id
        ? {
            order_id: id,
            env_type: 1,
            order_type: 1,
            refund_fee: 300,
            wx_order_id: 'rr',
            biz_meta: o.id,
            status: 8,
          }
        : { order_id: o.id, ...query },
    provide: async () => provided++,
    refund: async (c, o, r, left) => {
      assert.equal(left, 1200);
      return { refund_order_id: r.id, pay_order_id: o.id, pay_wx_order_id: o.tx, refund_wx_order_id: 'rr' };
    },
  };
  async function work(type) {
    center.run('UPDATE orders SET ' + type + '=0 WHERE ' + type + ' IS NOT NULL');
    return center.work(type);
  }
  return { center, create, get, manage, session, config, query, log, work, provided: () => provided };
}
test('星球云禁用 JSAPI、配置保密、按套餐键及价格上限校验', (t) => {
  const { center, create, manage, config } = setup(t);
  for (const patch of [{ sku: undefined }, { sku: '2:onetime' }, { cents: 1501 }, { cents: 0 }])
    assert.throws(() => create(patch));
  const data = manage();
  for (const v of [config.appSecret, config.token, config.liveKey, config.sandboxKey])
    assert(!JSON.stringify(data).includes(v));
  assert.throws(() => manage('xpay', { superAdmin: false, xpay: config }));
  assert.throws(() => manage('xpay', { xpay: { ...config, goods: config.goods.concat(config.goods) } }));
  const o = create();
  assert.equal(o.channel, 'xpay');
  assert.equal(create().id, o.id);
  assert.throws(() => center.settle(o, { trade_type: 'JSAPI', trade_state: 'SUCCESS' }));
  manage('xpay', { xpay: { ...config, enabled: false } });
  assert.throws(() => create({ ref: 'R2' }), { status: 423 });
});
test('双签名与优惠价、并发扫码唯一绑定、查单校验和幂等发货、退款终态', async (t) => {
  const { center, create, get, session, config, manage, query, work, log, provided } = setup(t);
  const { id, scene } = create();
  const attempts = await Promise.allSettled(
    [1, 2].map(() => center.checkout({ scene, code: 'login' }, true)),
  );
  assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1);
  const p = attempts.find((a) => a.value).value.payment;
  assert.equal(p.paySig, sign(config.liveKey, 'requestVirtualPayment&' + p.signData));
  assert.equal(p.signature, sign(session, p.signData));
  assert.equal(JSON.parse(p.signData).activitySellingPrice, 1200);
  assert(!JSON.stringify(p).includes(session));
  query.paid_fee = 1;
  await work('probe');
  assert(!get(id).tx);
  query.paid_fee = 1200;
  query.env_type = 2;
  await work('probe');
  assert(!get(id).tx);
  query.env_type = 1;
  await work('probe');
  assert.equal(get(id).tx, 'wx123');
  await work('delivery');
  assert(!get(id).delivered);
  await work('delivery');
  assert(get(id).delivered);
  assert.equal(log[0].sku, '1:onetime');
  center.run('UPDATE orders SET provide=0');
  await provideOne(center);
  assert.equal(provided(), 1);
  await provideOne(center);
  assert.equal(provided(), 1);
  const refund = { order: id, refundId: nonce(), refundVerified: true, cents: 300, remaining: 1200 };
  manage('refund', refund);
  await processRefund(center);
  assert.equal(manage().orders[0].reserved, 300);
  center.run('UPDATE refunds SET due=0');
  await processRefund(center);
  assert.equal(manage().orders[0].available, 900);
});
test('苹果订单不能后台退款，推送不能绕过微信查单，回调重试不重复开通', async (t) => {
  const { center, create, config, query, work, manage, log } = setup(t);
  const { id, scene } = create();
  await center.checkout({ scene, code: 'c' }, true);
  const ts = String(now()),
    n = nonce(),
    signature = createHash('sha1').update([config.token, ts, n].sort().join('')).digest('hex');
  const req = {
    method: 'POST',
    url: '/api/pay-center/xpay/notify?timestamp=' + ts + '&nonce=' + n + '&signature=' + signature,
  };
  const body = JSON.stringify({
    Event: 'xpay_goods_deliver_notify',
    MsgType: 'event',
    Env: 0,
    OpenId: 'user',
    OutTradeNo: id,
    GoodsInfo: { ProductId: 'plan1', Quantity: 1, OrigPrice: 1500, ActualPrice: 1200, Attach: id },
  });
  await assert.rejects(message(center, { ...req, url: req.url + 'a' }, body));
  query.status = 1;
  await assert.rejects(message(center, req, body));
  assert.equal(log.length, 0);
  query.status = 2;
  query.order_type = 7;
  assert.equal(JSON.parse(await message(center, req, body)).ErrCode, 1);
  await work('delivery');
  await work('delivery');
  assert.equal(JSON.parse(await message(center, req, body)).ErrCode, 0);
  assert.equal(await work('delivery'), false);
  assert.throws(() =>
    manage('refund', { order: id, refundId: nonce(), refundVerified: true, cents: 100, remaining: 1200 }),
  );
});
test('沙箱需显式授权，沙箱交易不发货、不计收入、不允许商户退款', async (t) => {
  const before = process.env.PAY_CENTER_XPAY_SANDBOX;
  t.after(() => {
    if (before === undefined) delete process.env.PAY_CENTER_XPAY_SANDBOX;
    else process.env.PAY_CENTER_XPAY_SANDBOX = before;
  });
  delete process.env.PAY_CENTER_XPAY_SANDBOX;
  const { center, create, manage, work } = setup(t, 1);
  assert.throws(() => create());
  process.env.PAY_CENTER_XPAY_SANDBOX = '1';
  const { id, scene } = create();
  await center.checkout({ scene, code: 'c' }, true);
  await work('probe');
  assert.equal(await work('delivery'), false);
  assert.equal(manage().stats.paid, 0);
  assert.throws(() =>
    manage('refund', { order: id, refundId: nonce(), refundVerified: true, cents: 100, remaining: 1200 }),
  );
});
test('官方查单接口使用原始请求体和对应环境密钥', async (t) => {
  const { center, config } = setup(t);
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = new URL(url);
    if (u.pathname === '/cgi-bin/stable_token')
      return Response.json({ access_token: 'test', expires_in: 7200 });
    assert.equal(u.pathname, '/xpay/query_order');
    assert.equal(u.searchParams.get('pay_sig'), sign(config.liveKey, u.pathname + '&' + opts.body));
    assert.deepEqual(JSON.parse(opts.body), { openid: 'user', order_id: '123', env: 0 });
    return Response.json({ errcode: 0, order: { status: 1 } });
  });
  assert.equal((await xpay.query(center.config(), { id: '123', payer: 'user' })).status, 1);
});

test('消息推送 URL 验证，外部退款以微信查单为准', async (t) => {
  const { center, config, query, work, create, manage } = setup(t);
  const s = server(center, nonce() + nonce());
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  t.after(() => s.close());
  const ts = String(now()),
    n = nonce();
  const sig = createHash('sha1').update([config.token, ts, n].sort().join('')).digest('hex');
  const url =
    'http://127.0.0.1:' +
    s.address().port +
    '/api/pay-center/xpay/notify?timestamp=' +
    ts +
    '&nonce=' +
    n +
    '&echostr=ok&signature=' +
    sig;
  assert.equal(await (await fetch(url)).text(), 'ok');
  assert.equal((await fetch(url + 'a')).status, 401);
  const { id, scene } = create();
  await center.checkout({ scene, code: 'c' }, true);
  await work('probe');
  const body = JSON.stringify({
    MsgType: 'event',
    Event: 'xpay_refund_notify',
    MchOrderId: id,
    OpenId: 'user',
    WxOrderId: query.wx_order_id,
    RefundFee: 1200,
  });
  const push = () => fetch(url, { method: 'POST', body });
  assert.equal((await push()).status, 200);
  assert.equal(manage().orders[0].available, 1200);
  query.left_fee = 300;
  assert.equal((await push()).status, 200);
  assert.equal(manage().orders[0].available, 300);
  assert.equal(manage().orders[0].refunded, 900);
});
test('用户登录期间停用商品即阻止签发', async (t) => {
  const { center, create, manage, get } = setup(t);
  const { id, scene } = create();
  center.xpay.login = async () => {
    manage('product', {
      product: { id: 'subscription', type: 'xboard', name: '测试', cents: 5000, enabled: false },
    });
    return { openid: 'user', session_key: nonce() };
  };
  await assert.rejects(center.checkout({ scene, code: 'c' }, true));
  assert.equal(get(id).payer, null);
});

test('暂停星球云后拒绝新单和调起支付，历史订单仍可签名查询', async (t) => {
  const { center, create, manage } = setup(t);
  const old = create();
  manage('toggle', { enabled: false });
  assert.throws(() => create({ ref: 'R2' }), { status: 423 });
  assert.throws(() => create({ ref: 'R2' }, 'query'));
  await assert.rejects(center.checkout({ scene: old.scene, code: 'login' }, true), { status: 403 });
  assert.equal(create({}, 'query').id, old.id);
  assert.throws(() => center.business('/api/pay-center/query', new Headers({'x-app': STAR}), '{}'));
});
