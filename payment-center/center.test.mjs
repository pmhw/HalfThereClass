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
  manage('toggle', { app: add.app, version: 3, enabled: true });
  function create(cents) {
    const path = '/api/pay-center/create',
      t = String(now()),
      n = nonce(),
      raw = JSON.stringify({ product: product.id, cents, ref: 'XQ01' });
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
  manage('toggle', { app: add.app, version: 4, enabled: false });
  assert.throws(() => manage('rotate', { app: add.app, version: 5 }));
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
  assert.throws(() => admin(center, { ...platform, merchant: true, superAdmin: false, refundVerified: true }));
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
