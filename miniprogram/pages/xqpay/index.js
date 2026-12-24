const { requestPayment, requestVirtualPayment } = require('../../services/payment.js');
const baseUrl = require('../../config/index.js').baseUrl;
// 旧码始终使用星球云接口，新码以 p 开头，不跨系统回退。
const validScene = /^(?:[0-9a-f]{32}|p[0-9a-f]{31})$/;
function post(path, data) {
  const api = baseUrl + (data.scene.startsWith('p') ? '/pay-center/' : '/mini-checkout/');
  return new Promise((resolve, reject) =>
    wx.request({
      url: api + path,
      method: 'POST',
      timeout: 15000,
      data,
      header: { 'content-type': 'application/json', Accept: 'application/json' },
      success: (r) =>
        r.statusCode === 200 && r.data && r.data.ok ? resolve(r.data) : reject({ status: r.statusCode }),
      fail: reject,
    }),
  );
}
function problem(e) {
  const reason = {
    404: '未找到订单，请返回商户页面重新扫码',
    410: '支付码已过期，请重新生成后扫码',
    409: '订单状态已变化，请返回原订单核对',
    429: '查询过于频繁，请稍后重试',
    422: '支付参数无效，请重新扫码',
    503: '支付服务暂不可用，请稍后重试',
  };
  if (e && e.status) return reason[e.status] || '暂时无法查询订单，请稍后重试（' + e.status + '）';
  const msg = (e && e.errMsg) || '';
  if (/domain list|合法域名/i.test(msg)) return '支付域名未配置，请联系商户';
  if (/timeout/i.test(msg)) return '查询超时，请检查网络后重试';
  return '无法连接支付服务，请检查网络或联系商户';
}
// 仅显示固定分类及数字错误码，微信原始报错可能含用户或订单信息。
function paymentFailure(e) {
  const msg = String(e?.errMsg || '');
  const hint = {
    '-15002': '此订单已尝试支付，请先核对账单，勿重复付款',
    '-15007': '微信登录状态已过期，请核对账单后返回商户重新下单',
    '-15010': '该套餐暂未上架，请联系商户',
    '-15013': '套餐价格与微信商品不一致，请联系商户',
    '-15017': '当前商户收款受限，请联系商户',
    '-15019': '当前商户收款受限，请联系商户',
  }[e?.errCode];
  if (typeof hint === 'string') return hint;
  const code = [e?.errno, e?.errCode].find((v) => /^-?\d{1,8}$/.test(String(v)));
  const suffix = code === undefined ? '' : '（错误码 ' + code + '）';
  if (
    /no permission|permission denied|access denied|banned|支付能力.{0,6}(?:拒|限制)|无支付权限/i.test(msg)
  ) {
    return '微信已限制本次小程序支付' + suffix + '，请联系商户核查支付权限，勿重复付款';
  }
  return '微信支付未完成' + suffix + '，请核对微信账单和订单状态，勿重复付款';
}
Page({
  data: { name: '', amount: '', busy: false, message: '正在核对订单…', paid: false, checking: false },
  onLoad(options) {
    // 微信小程序码传 scene，普通链接二维码传一次 URL 编码的 q。
    let scene = typeof options.scene === 'string' ? options.scene : '';
    if (options.q) {
      let url = '';
      try {
        url = decodeURIComponent(options.q);
      } catch {}
      const match = /^https:\/\/t\.wisonenerge\.com\/pay\/(?:\?scene=)?([0-9a-f]{32}|p[0-9a-f]{31})$/.exec(
        url,
      );
      scene = match && (!scene || scene === match[1]) ? match[1] : '';
    }
    this.scene = scene;
    if (!validScene.test(this.scene)) {
      this.setData({ message: '请从商户订单页重新扫码' });
      return;
    }
    this.setData({ sceneValid: true });
    this.refresh();
  },
  onUnload() {
    this.dead = true;
    clearTimeout(this.timer);
  },
  async refresh() {
    if (this.dead || this.data.busy || !validScene.test(this.scene)) return;
    clearTimeout(this.timer);
    this.setData({ busy: true });
    try {
      const x = await post('status', { scene: this.scene });
      if (this.dead) return;
      this.channel = x.channel;
      this.virtual = x.channel === 'xpay';
      const checking = this.data.checking && !x.paid;
      const poll = checking && ++this.tries < 10;
      let message = '请核对商品、实付金额及微信支付页面的收款方';
      if (x.paid) message = '支付已确认，请返回商户页面查看结果';
      else if (checking)
        message =
          this.launchError ||
          (poll
            ? '正在等待微信确认，请勿重复付款'
            : '尚未确认到账，请核对微信账单并查询订单状态，勿重复付款');
      if (x.sandbox) message = '沙箱测试，不开通真实权益。' + message;
      this.setData({
        name: x.name,
        amount: x.amount,
        paid: x.paid,
        checking,
        message,
        virtual: this.virtual,
      });
      if (poll) this.timer = setTimeout(() => this.refresh(), 2500);
    } catch (e) {
      if (!this.dead)
        this.setData({
          message:
            (this.launchError ? this.launchError + '。' : '') +
            problem(e) +
            (this.data.checking ? '。请勿重复付款' : ''),
          name: '',
        });
    } finally {
      if (!this.dead) this.setData({ busy: false });
    }
  },
  async pay() {
    if (this.data.busy || this.data.paid || this.data.checking || !this.data.name) return;
    if (this.virtual && typeof wx.requestVirtualPayment !== 'function') {
      this.setData({ message: '当前微信版本不支持虚拟支付，请升级微信后再试' });
      return;
    }
    this.setData({ busy: true, message: '正在向微信申请支付…' });
    this.launchError = '';
    let launched = false;
    try {
      const { code } = await new Promise((success, fail) => wx.login({ success, fail }));
      if (!code) throw Error();
      const x = await post('prepare', { scene: this.scene, code });
      if (this.dead) return;
      if (x.amount !== this.data.amount || x.name !== this.data.name) throw Error();
      const bridge = !this.scene.startsWith('p');
      const v2 = bridge ? x.payment?.channel === 'jsapi_v2' : x.channel === 'jsapi_v2';
      if (!bridge && x.channel !== this.channel) throw Error();
      this.virtual = bridge ? !v2 : x.channel === 'xpay';
      if (this.virtual && typeof wx.requestVirtualPayment !== 'function') {
        this.setData({ busy: false, message: '当前微信版本不支持虚拟支付，请升级微信后再试' });
        return;
      }
      if (
        v2 &&
        (x.payment?.signType !== 'MD5' ||
          !/^[A-F0-9]{32}$/.test(x.payment.paySign || '') ||
          !/^prepay_id=[\w-]+$/.test(x.payment.package || ''))
      )
        throw Error();
      launched = true;
      if (this.virtual) await requestVirtualPayment(x.payment, x.amount);
      else {
        if (x.channel === 'xpay' || x.payment?.mode) throw Error();
        await requestPayment(x.payment);
      }
    } catch (e) {
      if (this.dead) return;
      const cancelled = Number(e?.errCode) === -2 || /cancel/i.test(e?.errMsg || '');
      if (launched && this.virtual && cancelled) {
        this.setData({
          busy: false,
          checking: true,
          message: '已取消支付。请先核对账单，如需购买请返回商户重新下单',
        });
        this.launchError = this.data.message;
        this.tries = 10;
        return;
      }
      if (!launched || cancelled) {
        this.setData({
          busy: false,
          message: launched ? '已取消支付' : e && e.status ? problem(e) : '暂时无法支付，请返回原订单核对',
        });
        return;
      }
      this.launchError = paymentFailure(e);
    }
    if (!this.dead) {
      this.tries = 0;
      this.setData({ busy: false, checking: true, message: this.launchError || '等待微信确认' });
      return this.refresh();
    }
  },
});
