// services/payment.js - 支付相关 API

const { post } = require('../utils/request.js');

// 发起微信支付
const createWxPayment = (orderId) => {
  return post(`/payment/wx/${orderId}`);
};

// 调起微信支付
const requestPayment = (payParams) => {
  return new Promise((resolve, reject) => {
    wx.requestPayment({
      timeStamp: payParams.timeStamp,
      nonceStr: payParams.nonceStr,
      package: payParams.package,
      signType: payParams.signType || 'RSA',
      paySign: payParams.paySign,
      success: resolve,
      fail: reject,
    });
  });
};

const requestVirtualPayment = (params, amount) =>
  new Promise((resolve, reject) => {
    const { mode, signData, paySig, signature } = params || {};
    if (mode !== 'short_series_goods' || typeof signData !== 'string' || !paySig || !signature) {
      return reject(new Error('支付参数不完整'));
    }
    const data = JSON.parse(signData);
    const price = data.activitySellingPrice ?? data.goodsPrice;
    if (
      data.buyQuantity !== 1 ||
      !Number.isSafeInteger(price) ||
      price <= 0 ||
      (price / 100).toFixed(2) !== amount ||
      data.currencyType !== 'CNY'
    ) {
      return reject(new Error('支付金额不匹配'));
    }
    // Keep the exact signed bytes. Never serialize the parsed data back to WeChat.
    wx.requestVirtualPayment({ mode, signData, paySig, signature, success: resolve, fail: reject });
  });

module.exports = {
  requestVirtualPayment,
  createWxPayment,
  requestPayment,
};
