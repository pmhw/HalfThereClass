import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const path = new URL('../miniprogram/pages/xqpay/index.js', import.meta.url);
const require = createRequire(path);
function fixture(t, failure, scene = 'p' + 'a'.repeat(31)) {
  const item = { name: '测试', amount: '1.00', paid: false, ok: true };
  let page,
    calls = 0,
    tick;
  const wx = {
    login: ({ success }) => success({ code: 'test' }),
    request: ({ url, success }) => {
      assert.ok(url.includes(scene.startsWith('p') ? '/pay-center/' : '/mini-checkout/'));
      success({ statusCode: 200, data: { ...item, payment: item.payment || {} } });
    },
    requestPayment(options) {
      calls++;
      if (failure) options.fail(failure);
      else options.success();
    },
  };
  globalThis.wx = wx;
  t.after(() => {
    delete globalThis.wx;
  });
  runInNewContext(readFileSync(path, 'utf8'), {
    wx,
    require,
    Page: (p) => {
      page = p;
    },
    clearTimeout: () => {
      tick = null;
    },
    setTimeout: (fn) => {
      tick = fn;
    },
  });
  page.scene = scene;
  page.setData = (data) => Object.assign(page.data, data);
  return { page, item, count: () => calls, poll: () => tick?.() };
}

test('permission denial survives queries, suppresses details and blocks duplicate payment', async (t) => {
  const f = fixture(t, { errno: 102, errMsg: 'requestPayment:fail jsapi has no permission; appId=private' });
  await f.page.refresh();
  await f.page.pay();
  await f.poll();
  assert.match(f.page.data.message, /限制.*102/);
  assert.doesNotMatch(f.page.data.message, /private|等待/);
  await f.page.pay();
  assert.equal(f.count(), 1);
  f.item.paid = true;
  await f.poll();
  assert.match(f.page.data.message, /已确认/);
  assert.equal(f.page.data.checking, false);
});

test('WeChat restriction message from checkout', async (t) => {
  const f = fixture(t, { errMsg: '小程序对应支付能力已被限制' });
  await f.page.refresh();
  await f.page.pay();
  await f.poll();
  assert.match(f.page.data.message, /限制/);
  assert.doesNotMatch(f.page.data.message, /等待/);
});

test('cancel permits retry', async (t) => {
  const f = fixture(t, { errMsg: 'requestPayment:fail cancel' });
  await f.page.refresh();
  await f.page.pay();
  assert.equal(f.page.data.message, '已取消支付');
  await f.page.pay();
  assert.equal(f.count(), 2);
});

test('unknown error is not a permission claim', async (t) => {
  const f = fixture(t, { errMsg: 'requestPayment:fail private', errno: 999 });
  await f.page.refresh();
  await f.page.pay();
  assert.match(f.page.data.message, /未完成.*999/);
  assert.doesNotMatch(f.page.data.message, /private|权限/);
});

test('new code waits for server confirmation and stops automatic polling', async (t) => {
  const f = fixture(t, null, 'p' + 'a'.repeat(31));
  await f.page.refresh();
  await f.page.pay();
  assert.match(f.page.data.message, /等待/);
  for (let i = 0; i < 9; i++) await f.poll();
  assert.match(f.page.data.message, /尚未确认/);
  assert.equal(f.poll(), undefined);
  f.item.paid = true;
  await f.page.refresh();
  assert.equal(f.page.data.paid, true);
});

for (const scene of ['a'.repeat(32), 'p' + 'b'.repeat(31)]) {
  test('星球云新旧二维码均走虚拟支付，原始签名串不变 ' + scene[0], async (t) => {
    const f = fixture(t, null, scene);
    const signData = JSON.stringify(
      { currencyType: 'CNY', goodsPrice: 150, buyQuantity: 1, activitySellingPrice: 100 },
      null,
      2,
    );
    if (scene.startsWith('p')) f.item.channel = 'xpay';
    f.item.payment = { mode: 'short_series_goods', signData, paySig: 'sig', signature: 'user' };
    let observed;
    globalThis.wx.requestVirtualPayment = (options) => {
      observed = options;
      options.success();
    };
    await f.page.refresh();
    await f.page.pay();
    assert.equal(observed.signData, signData);
    assert.equal(f.count(), 0);
    assert.equal(f.page.data.paid, false);
    f.item.paid = true;
    await f.poll();
    assert(f.page.data.paid);
  });
}
test('不支持虚拟支付时不走普通支付，金额改变不调起支付', async (t) => {
  const f = fixture(t, null, 'a'.repeat(32));
  await f.page.refresh();
  await f.page.pay();
  assert.match(f.page.data.message, /升级微信/);
  let invoked = false;
  globalThis.wx.requestVirtualPayment = () => {
    invoked = true;
  };
  f.item.payment = {
    mode: 'short_series_goods',
    signData: JSON.stringify({ currencyType: 'CNY', goodsPrice: 1000, buyQuantity: 1 }),
    paySig: 'sig',
    signature: 'user',
  };
  await f.page.pay();
  assert(!invoked);
  assert.equal(f.count(), 0);
});
for (const scene of ['a'.repeat(32), 'p' + 'a'.repeat(31)]) {
  test('V2 JSAPI 支付码 ' + scene[0], async (t) => {
    const f = fixture(t, null, scene);
    const p = {
      signType: 'MD5',
      paySign: 'A'.repeat(32),
      package: 'prepay_id=wx123',
      timeStamp: '1234567890',
      nonceStr: 'n',
    };
    if (scene.startsWith('p')) f.item.channel = 'jsapi_v2';
    else p.channel = 'jsapi_v2';
    f.item.payment = p;
    let observed;
    globalThis.wx.requestPayment = (options) => {
      observed = options;
      options.success();
    };
    await f.page.refresh();
    await f.page.pay();
    assert.equal(observed.signType, 'MD5');
    assert.equal(observed.paySign, p.paySign);
    assert.equal(f.page.data.paid, false);
  });
}
