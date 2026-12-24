import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createCipheriv } from 'node:crypto';
import { createRequire } from 'node:module';
import { Center, mac } from './center.mjs';
import { server, admin } from './server.mjs';
import { now, nonce } from './wechat.mjs';

const key = () => nonce() + nonce();
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const config = {
  origin: 'https://example.com',
  mchid: '1234567890',
  appid: 'wx1234567890123456',
  apiV3: nonce(),
  serial: 'ABC',
  platformId: 'PUB_KEY_ID_1',
  appSecret: nonce(),
  privateKey: pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
  platformKey: pair.publicKey.export({ format: 'pem', type: 'spki' }),
  apps: ['a', 'b'].map((id) => ({
    id,
    enabled: true,
    callback: 'https://example.com/' + id,
    secret: key(),
    notifySecret: key(),
    products: [{ id: 'p', type: 'course', name: '课程', cents: 100, enabled: true }],
  })),
};
function request(center, app = 'a', ref = 'r', action = 'create', n = nonce(), t = String(now())) {
  const path = '/api/pay-center/' + action,
    raw = JSON.stringify({ ref, product: 'p' });
  const h = new Headers({
    'x-app': app,
    'x-time': t,
    'x-nonce': n,
    'x-signature': mac(config.apps.find((a) => a.id === app).secret, 'POST', path, app, t, n, raw),
  });
  return center.business(path, h, raw);
}
function payment(o) {
  return {
    appid: config.appid,
    mchid: config.mchid,
    out_trade_no: o.id,
    transaction_id: '12345',
    trade_state: 'SUCCESS',
    trade_type: 'JSAPI',
    amount: { total: 100, currency: 'CNY' },
  };
}
function signed(data) {
  const iv = nonce().slice(0, 12),
    e = createCipheriv('aes-256-gcm', Buffer.from(config.apiV3), Buffer.from(iv));
  e.setAAD(Buffer.from('transaction'));
  const ciphertext = Buffer.concat([e.update(JSON.stringify(data)), e.final(), e.getAuthTag()]).toString(
    'base64',
  );
  const body = JSON.stringify({
    event_type: 'TRANSACTION.SUCCESS',
    resource: { algorithm: 'AEAD_AES_256_GCM', nonce: iv, associated_data: 'transaction', ciphertext },
  });
  const t = String(now()),
    n = nonce();
  const signature = sign('RSA-SHA256', Buffer.from([t, n, body, ''].join('\n')), pair.privateKey).toString(
    'base64',
  );
  return {
    method: 'POST',
    body,
    headers: {
      'wechatpay-timestamp': t,
      'wechatpay-nonce': n,
      'wechatpay-signature': signature,
      'wechatpay-serial': config.platformId,
    },
  };
}
test('应用隔离、重放、价格快照、管理权限数据范围', async () => {
  const center = new Center(':memory:', key());
  center.configure(config);
  const n = nonce(),
    o = request(center, 'a', 'r', 'create', n);
  assert.throws(() => request(center, 'a', 'r', 'create', n));
  assert.throws(() => request(center, 'a', 'r', 'create', nonce(), String(now() - 301)));
  assert.throws(() => request(center, 'b', 'r', 'query'));
  assert.notEqual(request(center, 'b').id, o.id);
  assert.equal(request(center).id, o.id);
  const snapshot = admin(center, {
    action: 'product',
    version: 1,
    app: 'a',
    product: { ...config.apps[0].products[0], cents: 200 },
  });
  assert.equal(snapshot.orders.length, 1);
  assert(!JSON.stringify(snapshot).includes(config.apps[0].secret));
  assert.equal(request(center).cents, 100);
  assert.equal(request(center, 'a', 'new').cents, 200);
  assert.throws(() => admin(center, { action: 'toggle', version: 1, app: 'a', enabled: false }));
  admin(center, { action: 'toggle', version: 2, app: 'a', enabled: false });
  assert.throws(() => request(center));
  await assert.rejects(center.checkout({ scene: o.scene, code: 'x' }, true));
  center.run('UPDATE orders SET expires=0');
  await assert.rejects(center.checkout({ scene: o.scene }, false), { status: 410 });
  center.db.close();
});
test('签名与金额校验、64 次并发通知、失败重试', async (t) => {
  let sent = 0;
  const center = new Center(':memory:', key(), {}, async (url, { body, headers: h }) => {
    sent++;
    assert.equal(url, config.apps[0].callback);
    assert.equal(
      h['x-signature'],
      mac(config.apps[0].notifySecret, 'paid', 'a', '1', h['x-time'], h['x-nonce'], body),
    );
    return Response.json({ ack: sent === 1 ? 'wrong' : JSON.parse(body).id });
  });
  center.configure(config);
  const o = request(center),
    data = payment(o);
  const s = server(center, key());
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    s.close();
    center.db.close();
  });
  const url = 'http://127.0.0.1:' + s.address().port;
  assert.equal((await fetch(url + '/internal/manage', { method: 'POST', body: '{}' })).status, 401);
  const send = async (init) => (await fetch(url + '/api/pay-center/notify/1', init)).status;
  const init = signed(data);
  assert.equal(await send({ ...init, body: init.body + ' ' }), 401);
  for (const patch of [{ amount: { total: 1, currency: 'CNY' } }, { appid: 'bad' }, { mchid: 'bad' }])
    assert.equal(await send(signed({ ...data, ...patch })), 409);
  assert.equal(request(center).paid, false);
  const responses = await Promise.all(Array.from({ length: 64 }, () => send(init)));
  assert(responses.every((x) => x === 204));
  assert.equal(center.get("SELECT count(*) n FROM audit WHERE event='payment.confirmed'").n, 1);
  assert.equal(await center.work('delivery'), true);
  assert.equal(await center.work('delivery'), false);
  center.run('UPDATE orders SET delivery=0');
  await center.work('delivery');
  await send(init);
  assert.equal(await center.work('delivery'), false);
  assert.equal(sent, 2);
});
test('预支付超时后查单补偿', async () => {
  const center = new Center(':memory:', key(), {
    prepare: async () => {
      throw Error('timeout');
    },
    query: async (c, o) => payment(o),
  });
  center.configure(config);
  const o = request(center);
  await assert.rejects(center.checkout({ scene: o.scene, code: 'test' }, true));
  center.run('UPDATE orders SET probe=0');
  await center.work('probe');
  assert.equal(request(center).paid, true);
  assert.equal(await center.work('probe'), false);
  center.db.close();
});
test('通用扫码页保留原码和原链接，隔离新码', async () => {
  let page;
  const urls = [];
  globalThis.Page = (x) => {
    page = x;
  };
  globalThis.wx = {
    request: ({ url, success }) => {
      urls.push(url);
      success({ statusCode: 200, data: { ok: true, name: '课程', amount: '1.00' } });
    },
  };
  createRequire(import.meta.url)('../miniprogram/pages/xqpay/index.js');
  for (const [scene, path] of [
    ['a'.repeat(32), 'mini-checkout'],
    ['p' + '1'.repeat(31), 'pay-center'],
  ]) {
    for (const options of [
      { scene },
      { q: encodeURIComponent('https://t.wisonenerge.com/pay/?scene=' + scene) },
    ]) {
      const instance = {
        ...page,
        data: { ...page.data },
        setData(p) {
          Object.assign(this.data, p);
        },
      };
      instance.onLoad(options);
      await new Promise((r) => setImmediate(r));
      assert(urls.pop().endsWith('/' + path + '/status'));
      assert.equal(instance.data.amount, '1.00');
    }
  }
});
test('模拟微信下单、调起支付签名及主动查单响应验签', async (t) => {
  const { verify } = await import('node:crypto');
  const center = new Center(':memory:', key());
  center.configure(config);
  const o = request(center);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++;
    const target = new URL(url);
    if (target.host === 'api.weixin.qq.com') return Response.json({ openid: 'test' });
    assert.equal(target.host, 'api.mch.weixin.qq.com');
    const h = Object.fromEntries(
      [...options.headers.authorization.matchAll(/(\w+)="([^"]+)"/g)].map(([, k, v]) => [k, v]),
    );
    const msg = [
      options.method,
      target.pathname + target.search,
      h.timestamp,
      h.nonce_str,
      options.body || '',
      '',
    ].join('\n');
    assert(verify('RSA-SHA256', Buffer.from(msg), pair.publicKey, Buffer.from(h.signature, 'base64')));
    if (options.body) {
      const body = JSON.parse(options.body);
      assert.equal(body.amount.total, 100);
      assert.equal(body.notify_url, config.origin + '/api/pay-center/notify/1');
      assert.equal(body.out_trade_no, o.id);
    } else assert.equal(target.pathname, '/v3/pay/transactions/out-trade-no/' + o.id);
    const raw = JSON.stringify(options.body ? { prepay_id: 'test' } : payment(o));
    const time = String(now()),
      n = nonce();
    const signature = sign(
      'RSA-SHA256',
      Buffer.from([time, n, raw, ''].join('\n')),
      pair.privateKey,
    ).toString('base64');
    return new Response(raw, {
      headers: {
        'Wechatpay-Timestamp': time,
        'Wechatpay-Nonce': n,
        'Wechatpay-Serial': config.platformId,
        'Wechatpay-Signature': signature,
      },
    });
  });
  const { payment: p } = await center.checkout({ scene: o.scene, code: 'test' }, true);
  assert(
    verify(
      'RSA-SHA256',
      Buffer.from([config.appid, p.timeStamp, p.nonceStr, p.package, ''].join('\n')),
      pair.publicKey,
      Buffer.from(p.paySign, 'base64'),
    ),
  );
  center.run('UPDATE orders SET probe=0');
  await center.work('probe');
  assert.equal(calls, 3);
  assert.equal(request(center).paid, true);
  center.db.close();
});
test('配置初始化、追加商户、加密存储与防覆盖', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'htc-center-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.sqlite'),
    secret = key();
  const cli = (cmd, input) =>
    spawnSync(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url)), cmd], {
      env: { ...process.env, PAY_CENTER_KEY: secret, PAY_CENTER_DB: path },
      input: JSON.stringify(input),
    });
  assert.equal(cli('configure', config).status, 0);
  assert.equal(cli('configure', config).status, 1);
  assert.equal(cli('add-app', { ...config.apps[0], id: 'c', secret: key(), notifySecret: key() }).status, 0);
  const center = new Center(path, secret);
  assert.equal(center.config().apps.length, 3);
  assert.equal(center.config(1).apps.length, 2);
  center.db.close();
  assert(!readFileSync(path).includes(config.apps[0].secret));
});
test('从空库接入、权限、密钥仅一次、星球云签名限额、旧订单价格', () => {
  const center = new Center(':memory:', key());
  const manage = (action, body = {}) =>
    admin(center, { action, superAdmin: true, actor: 1, version: 0, ...body });
  const add = {
    name: '星球云',
    app: 'xingqiuyun',
    callback: 'https://xingqiuyun.pro/api/v1/guest/payment/notify/Duixiao/abc12345',
  };
  assert.equal(manage('list').configured, false);
  assert.throws(() => manage('add', { ...add, superAdmin: false }));
  for (const callback of [
    'http://example.org/cb',
    'https://127.0.0.1/cb',
    'https://example.org/cb?x=1',
    'https://example.org:9000/cb',
  ])
    assert.throws(() => manage('add', { ...add, app: 'other', callback }));
  const first = manage('add', add);
  assert.equal(first.configured, false);
  assert.equal(first.apps[0].enabled, false);
  assert(!JSON.stringify(manage('list')).includes(first.issued.secret));
  assert.throws(() => manage('toggle', { app: add.app, version: 1, enabled: true }));
  assert.throws(() => manage('wechat', { version: 1, wechat: config, superAdmin: false }));
  const linked = manage('wechat', { version: 1, wechat: config });
  assert.equal(linked.configured, true);
  assert(!JSON.stringify(linked).includes(config.appSecret));
  const product = { id: 'subscription', type: 'xboard', name: '星球云订阅', enabled: true, cents: 10000 };
  manage('product', { app: add.app, version: 2, product });
  assert.throws(() => manage('toggle', { app: add.app, version: 3, enabled: true }));
  manage('xpay', {
    app: add.app,
    version: 3,
    xpay: {
      offerId: '123',
      env: 0,
      enabled: true,
      token: nonce(),
      liveKey: key(),
      goods: [{ sku: '1:monthly', productId: 'test', price: 1500, name: '月卡' }],
    },
  });
  manage('toggle', { app: add.app, version: 4, enabled: true });
  function create(cents) {
    const path = '/api/pay-center/create',
      t = String(now()),
      n = nonce(),
      raw = JSON.stringify({ product: product.id, sku: '1:monthly', cents, ref: 'XQ01' });
    return center.business(
      path,
      new Headers({
        'x-app': add.app,
        'x-time': t,
        'x-nonce': n,
        'x-signature': mac(first.issued.secret, 'POST', path, add.app, t, n, raw),
      }),
      raw,
    );
  }
  for (const v of [0, 1.5, 10001, undefined]) assert.throws(() => create(v));
  assert.equal(create(1200).cents, 1200);
  assert.throws(() => create(1300));
  manage('toggle', { app: add.app, version: 5, enabled: false });
  assert.throws(() => manage('rotate', { app: add.app, version: 6 }));
  center.db.close();
});
import { processRefund } from './refunds.mjs';
function refundFixture() {
  const gateway = {
    query: async (c, o) => payment(o),
    refund: async (c, o, r) => refundReply(o, r, 'PROCESSING'),
    queryRefund: async (c, r) => refundReply({ id: r.orderId }, r, 'SUCCESS'),
  };
  const center = new Center(':memory:', key(), gateway);
  center.configure(config);
  const o = request(center);
  center.settle(o, payment(o));
  const bind = {
    actor: 1,
    superAdmin: true,
    app: 'a',
    action: 'bindOwner',
    owner: 7,
    previous: null,
    version: 1,
  };
  admin(center, bind);
  const input = {
    actor: 7,
    merchant: true,
    action: 'refund',
    app: 'a',
    order: o.id,
    refundId: nonce(),
    version: 1,
    cents: 35,
    remaining: 100,
  };
  const list = () => admin(center, { actor: 7, merchant: true, action: 'list' });
  return { center, gateway, input, bind, list };
}
function refundReply(o, r, status) {
  return {
    status,
    transaction_id: '12345',
    out_trade_no: o.id,
    out_refund_no: r.id,
    refund_id: 'wx' + r.id,
    amount: { total: 100, refund: r.cents, currency: 'CNY' },
  };
}
test('平台退款需逐笔验证，不能借用商户绑定，验证不改变原绑定', () => {
  const { center, input, list } = refundFixture();
  const platform = { ...input, actor: 1, merchant: false, superAdmin: true };
  assert.equal(admin(center, { ...platform, action: 'list' }).canRefund, true);
  assert.throws(() => admin(center, { ...platform, actor: 7 }));
  assert.throws(() => admin(center, { ...platform, superAdmin: false, refundVerified: true }));
  assert.throws(() =>
    admin(center, { ...platform, merchant: true, superAdmin: false, refundVerified: true }),
  );
  admin(center, { ...platform, refundVerified: true });
  assert.equal(list().orders[0].available, 65);
  assert.throws(() => admin(center, platform));
  center.db.close();
});
test('仅商户绑定账号可退款，禁止跨商户、未支付及无效金额', () => {
  const { center, input, bind, list } = refundFixture();
  assert.deepEqual(
    list().apps.map((a) => a.id),
    ['a'],
  );
  assert.deepEqual(list().events, []);
  const unpaid = request(center, 'a', 'unpaid');
  for (const patch of [
    { app: 'b' },
    { actor: 8 },
    { merchant: false },
    { order: unpaid.id },
    { action: 'toggle', enabled: false },
    { remaining: 101 },
    { action: 'bindOwner', owner: 8 },
    { actor: 1, merchant: false, superAdmin: true },
  ])
    assert.throws(() => admin(center, { ...input, ...patch }));
  for (const cents of [-1, 0, 1.1, '1', 101, Number.MAX_SAFE_INTEGER + 1, null])
    assert.throws(() => admin(center, { ...input, cents }));
  assert.throws(() => admin(center, { ...bind, app: 'b' }));
  admin(center, { ...bind, previous: 7, owner: null });
  assert.throws(list);
  assert.equal(center.get('SELECT count(*) n FROM refunds').n, 0);
  center.db.close();
});
test('部分退款、重复请求和余款一次退清，处理中不得再提交', async () => {
  const { center, input, list } = refundFixture();
  admin(center, input);
  admin(center, input);
  assert.equal(list().orders[0].refunds.length, 1);
  assert.equal(list().orders[0].available, 65);
  assert.throws(() => admin(center, { ...input, cents: 36 }));
  assert.throws(() => admin(center, { ...input, refundId: nonce(), remaining: 65 }));
  await processRefund(center);
  assert.equal(list().orders[0].refunds[0].state, 'PROCESSING');
  center.run('UPDATE refunds SET due=0');
  await processRefund(center);
  const next = { ...input, refundId: nonce(), remaining: 65 };
  assert.throws(() => admin(center, { ...next, cents: 66 }));
  assert.throws(() => admin(center, { ...next, remaining: 100 }));
  admin(center, { ...next, cents: 65 });
  await processRefund(center);
  center.run('UPDATE refunds SET due=0 WHERE state=?', 'PROCESSING');
  await processRefund(center);
  const o = list().orders[0];
  assert.deepEqual([o.available, o.refunded, o.reserved], [0, 100, 0]);
  assert.throws(() => admin(center, { ...next, refundId: nonce(), cents: 1, remaining: 0 }));
  center.db.close();
});
test('退款响应丢失只查原单，金额不符不放行，关闭后恢复额度', async () => {
  const { center, gateway, input, list } = refundFixture();
  let posts = 0;
  gateway.refund = async () => {
    posts++;
    throw Error('timeout');
  };
  admin(center, input);
  await processRefund(center);
  for (const state of ['mismatch', 'ABNORMAL', 'CLOSED']) {
    gateway.queryRefund = async (c, r) =>
      refundReply(
        { id: r.orderId },
        state === 'mismatch' ? { ...r, cents: 1 } : r,
        state === 'mismatch' ? 'SUCCESS' : state,
      );
    center.run('UPDATE refunds SET due=0');
    await processRefund(center);
    assert.equal(list().orders[0].available, state === 'CLOSED' ? 100 : 65);
  }
  assert.equal(posts, 1);
  gateway.query = async () => {
    throw Error('unavailable');
  };
  admin(center, { ...input, refundId: nonce() });
  await processRefund(center);
  assert.equal(list().orders[0].available, 100);
  assert.equal(posts, 1);
  center.db.close();
});
test('并发提交同一订单只占用一次退款额度', async (t) => {
  const { center, input, list } = refundFixture();
  const token = key(),
    svc = server(center, token);
  await new Promise((resolve) => svc.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    svc.close();
    center.db.close();
  });
  const statuses = await Promise.all(
    Array.from(
      { length: 20 },
      async () =>
        (
          await fetch('http://127.0.0.1:' + svc.address().port + '/internal/manage', {
            method: 'POST',
            headers: { authorization: 'Bearer ' + token },
            body: JSON.stringify({ ...input, refundId: nonce() }),
          })
        ).status,
    ),
  );
  assert.equal(statuses.filter((x) => x === 200).length, 1);
  assert.equal(statuses.filter((x) => x === 409).length, 19);
  assert.equal(list().orders[0].reserved, 35);
});

test('按商户 V2 切换、星球云及多商户、签名通知和历史渠道隔离', async (t) => {
  const { signV2 } = await import('./v2.mjs');
  const center = new Center(':memory:', key());
  t.after(() => center.db.close());
  const star = {
    ...config.apps[0],
    id: 'xingqiuyun',
    enabled: false,
    secret: key(),
    notifySecret: key(),
    products: [{ id: 'subscription', name: '星球云', type: 'xboard', cents: 31000, enabled: true }],
  };
  center.configure({ ...config, apps: [...config.apps, star] });
  const old = request(center);
  const apiV2 = nonce();
  const opts = {
    action: 'wechat',
    superAdmin: true,
    version: 1,
    actor: 1,
    wechat: { apiV2, v2Ip: '192.0.2.10' },
  };
  assert.throws(() => admin(center, { ...opts, superAdmin: false }));
  assert.throws(() => admin(center, { ...opts, wechat: { ...opts.wechat, apiV2: config.apiV3 } }));
  assert.throws(() => admin(center, { ...opts, wechat: { ...opts.wechat, v2Ip: 'invalid' } }));
  const result = admin(center, opts);
  assert(result.apps.every((a) => !a.useV2));
  assert.equal(result.preview.serial, config.serial);
  assert(!JSON.stringify(result).includes(config.apiV3));
  assert(!admin(center, { action: 'list' }).preview);
  const route = (app, version, enabled = true, superAdmin = true) =>
    admin(center, { action: 'merchantV2', app, version, enabled, superAdmin, actor: 1 });
  assert.throws(() => route('a', 2, true, false));
  route('a', 2);
  assert.throws(() => route('b', 2));
  route(star.id, 3);
  assert(result.v2Ready && result.hasV2Key && !JSON.stringify(result).includes(apiV2));
  assert.equal(request(center).id, old.id);
  assert.equal(request(center).channel, 'jsapi');
  admin(center, { action: 'toggle', app: star.id, version: 4, enabled: true });
  assert.throws(() => route(star.id, 5, false));
  const path = '/api/pay-center/create';
  function create(cents) {
    const raw = JSON.stringify({ ref: 'r', product: 'subscription', cents, sku: '1:month_price' });
    const n = nonce(),
      ts = String(now());
    return center.business(
      path,
      new Headers({
        'x-app': star.id,
        'x-time': ts,
        'x-nonce': n,
        'x-signature': mac(star.secret, 'POST', path, star.id, ts, n, raw),
      }),
      raw,
    );
  }
  assert.throws(() => create(31001));
  const o = create(1500);
  assert.throws(() => create(1501));
  assert.equal(o.channel, 'jsapi_v2');
  assert.equal(request(center, 'a', 'next').channel, 'jsapi_v2');
  assert.equal(request(center, 'b', 'next').channel, 'jsapi');
  route('a', 5, false);
  assert.equal(request(center, 'a', 'next').channel, 'jsapi_v2');
  assert.equal(request(center, 'a', 'after').channel, 'jsapi');
  const c = center.config();
  const base = {
    return_code: 'SUCCESS',
    result_code: 'SUCCESS',
    appid: c.appid,
    mch_id: c.mchid,
    nonce_str: nonce(),
    trade_type: 'JSAPI',
  };
  const paid = { ...base, total_fee: '1500', transaction_id: '81234567', out_trade_no: o.id };
  function xml(d) {
    return (
      '<xml>' +
      Object.entries({ ...d, sign: signV2(d, apiV2) })
        .map(([k, v]) => '<' + k + '><![CDATA[' + v + ']]></' + k + '>')
        .join('') +
      '</xml>'
    );
  }
  const real = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = real;
  });
  globalThis.fetch = async (url, options) => {
    if (url.startsWith('https://api.weixin.qq.com/sns/')) return Response.json({ openid: 'test' });
    assert.match(options.body, /<sign>[A-F0-9]{32}<\/sign>/);
    if (url.endsWith('/orderquery')) return new Response(xml({ ...paid, trade_state: 'SUCCESS' }));
    assert(url.endsWith('/unifiedorder'));
    assert(options.body.includes('<notify_url>https://example.com/api/pay-center/notify/v2/5</notify_url>'));
    assert(options.body.includes('<total_fee>1500</total_fee>'));
    return new Response(xml({ ...base, prepay_id: 'wx123' }));
  };
  const { payment: p } = await center.checkout({ scene: o.scene, code: 'test' }, true);
  assert.equal(p.signType, 'MD5');
  const { paySign, ...fields } = p;
  assert.equal(paySign, signV2({ ...fields, appId: c.appid }, apiV2));
  assert.equal((await center.gateway.query(c, o)).amount.total, 1500);
  const app = server(center, key());
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const notify = (body) =>
    real('http://127.0.0.1:' + app.address().port + '/api/pay-center/notify/v2/5', { method: 'POST', body });
  for (const body of [
    xml({ ...paid, total_fee: '1' }),
    xml({ ...paid, mch_id: '1' }),
    xml({ ...paid, fee_type: 'USD' }),
    xml(paid).replace('1500', '1600'),
    xml(paid).replace('<xml>', '<xml><appid>other</appid>'),
    '<!DOCTYPE xml>' + xml(paid),
  ]) {
    assert(!(await notify(body)).ok);
  }
  assert.equal(center.get('SELECT tx FROM orders WHERE id=?', o.id).tx, null);
  const responses = await Promise.all(Array.from({ length: 10 }, () => notify(xml(paid))));
  for (const r of responses) assert.match(await r.text(), /<return_code>SUCCESS/);
  assert.equal(center.get("SELECT count(*) AS n FROM audit WHERE event='payment.confirmed'").n, 1);
  assert.equal(center.get('SELECT tx FROM orders WHERE id=?', o.id).tx, paid.transaction_id);
  assert(!(await notify(xml({ ...paid, transaction_id: '12345' }))).ok);
});

test('旧版全局配置仅由原有商户继承，切换后旧订单和凭据不变', () => {
  const center = new Center(':memory:', key());
  center.configure({ ...config, useV2: true, apiV2: nonce(), v2Ip: '192.0.2.1' });
  assert.equal(request(center).channel, 'jsapi_v2');
  const added = admin(center, {
    action: 'add',
    actor: 1,
    superAdmin: true,
    version: 1,
    app: 'new',
    name: 'new',
    callback: 'https://example.com/new',
  });
  assert.equal(added.apps.find((a) => a.id === 'new').useV2, false);
  const old = center.config(1);
  admin(center, { action: 'merchantV2', actor: 1, superAdmin: true, version: 2, app: 'a', enabled: false });
  assert.equal(request(center).channel, 'jsapi_v2');
  assert.equal(request(center, 'a', 'second').channel, 'jsapi');
  assert.equal(request(center, 'b').channel, 'jsapi_v2');
  assert.equal(center.config().apiV2, old.apiV2);
  assert.equal(center.config(1).apps[0].useV2, true);
  center.db.close();
});

test('V2 未配置不能启用，旧页面全局切换请求不生效', () => {
  const center = new Center(':memory:', key());
  center.configure(config);
  const opts = { superAdmin: true, actor: 1, version: 1, app: 'a' };
  assert.throws(() => admin(center, { ...opts, action: 'merchantV2', enabled: true }), { status: 422 });
  assert.throws(() => admin(center, { ...opts, action: 'wechat', wechat: { useV2: true } }), { status: 409 });
  assert.equal(center.config().version, 1);
  center.db.close();
});

test('按商户分页，限制每页数量并保持倒序', () => {
  const center = new Center(':memory:', key());
  center.configure(config);
  for (let n = 0; n < 23; n++) request(center, 'a', 'r' + n);
  request(center, 'b', 'other');
  const list = (offset, pageSize) => admin(center, { action: 'list', app: 'a', offset, pageSize });
  assert.equal(list(0, 10).stats.total, 23);
  assert.equal(list(0, 10).orders.length, 10);
  assert.equal(list(10, 10).orders[0].ref, 'r12');
  assert.deepEqual(
    list(20, 10).orders.map((o) => o.ref),
    ['r2', 'r1', 'r0'],
  );
  assert.equal(list(0, 50).orders.length, 23);
  assert.equal(list(0).pageSize, 25);
  assert.throws(() => list(0, 1000));
  assert.throws(() => list(-1, 10));
  center.db.close();
});

test('北京时间跨月分页及扣除退款，外部退款不重复扣减', () => {
  const center = new Center(':memory:', key());
  center.configure(config);
  const boundary = Date.parse('2027-01-01T00:00:00+08:00') / 1000;
  const list = (month, offset = 0) =>
    admin(center, { action: 'list', app: 'a', month, offset, pageSize: 10 });
  for (let i = 0; i < 14; i++) {
    const o = request(center, 'a', 't' + i);
    center.run(
      'UPDATE orders SET expires=?,paid=?,tx=?,leftFee=?,xenv=? WHERE id=?',
      boundary + 600,
      i === 13 ? null : i === 0 ? boundary - 1 : boundary,
      i === 13 ? null : String(i),
      i === 2 ? 60 : null,
      i === 3 ? 1 : 0,
      o.id,
    );
    if (i === 1 || i === 2 || i === 4 || i === 5)
      center.run(
        'INSERT INTO refunds(id,orderId,actor,cents,state,created) VALUES(?,?,?,?,?,?)',
        nonce(),
        o.id,
        1,
        i === 2 ? 40 : 100,
        i === 4 ? 'FAILED' : i === 5 ? 'PROCESSING' : 'SUCCESS',
        boundary + 3600000,
      );
  }
  assert.equal(list('2026-12').stats.cents, 100);
  const j = list('2027-01');
  assert.equal(j.stats.total, 13);
  assert.equal(j.stats.paid, 10);
  assert.equal(j.stats.cents, 960);
  assert.equal(j.stats.pending, 10);
  assert.equal(list('2027-01', 10).orders.length, 3);
  assert.equal(list('2027-01', 10).stats.cents, 960);
  assert.equal(list('').stats.cents, 1060);
  assert.equal(list('2027-02').stats.cents, 0);
  assert.throws(() => list('2026-13'));
  center.db.close();
});
