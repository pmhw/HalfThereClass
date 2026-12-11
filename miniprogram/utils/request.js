// utils/request.js - 网络请求封装

const config = require('../config/index.js');

function cleanData(data) {
  if (!data || typeof data !== 'object') return {};
  const result = {};
  Object.keys(data).forEach((key) => {
    const value = data[key];
    if (value === undefined || value === null || value === '') return;
    result[key] = value;
  });
  return result;
}

const request = (options) => {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('token');
    const silent = !!options.silent;

    wx.request({
      url: config.baseUrl + options.url,
      method: options.method || 'GET',
      data: cleanData(options.data),
      header: {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
        ...options.header,
      },
      success: (res) => {
        const { code, message, data } = res.data || {};

        if (code === 0) {
          resolve(data);
        } else if (code === 401) {
          const text = Array.isArray(message) ? message.join('，') : (message || '请先登录');
          const isAuthAttempt = /\/auth\/(wx-login|sms\/login|mobile-login)/.test(String(options.url || ''));
          if (!isAuthAttempt) {
            wx.removeStorageSync('token');
            wx.removeStorageSync('userInfo');
          }
          if (!silent) {
            wx.showToast({
              title: String(text).slice(0, 40),
              icon: 'none',
            });
          }
          reject(new Error(text));
        } else {
          const text = Array.isArray(message) ? message.join('，') : (message || '请求失败');
          if (require('./freeze.js').isFrozenMessage(text)) {
            require('./freeze.js').lock(text);
          } else if (!silent) {
            wx.showToast({
              title: text,
              icon: 'none',
            });
          }
          reject(new Error(text));
        }
      },
      fail: (err) => {
        if (!silent) {
          wx.showToast({
            title: '网络异常，请检查网络',
            icon: 'none',
          });
        }
        reject(err);
      },
    });
  });
};

module.exports = {
  get: (url, data, opts) => request({ url, method: 'GET', data, ...(opts || {}) }),
  post: (url, data, opts) => request({ url, method: 'POST', data, ...(opts || {}) }),
  put: (url, data, opts) => request({ url, method: 'PUT', data, ...(opts || {}) }),
  delete: (url, data, opts) => request({ url, method: 'DELETE', data, ...(opts || {}) }),
};
