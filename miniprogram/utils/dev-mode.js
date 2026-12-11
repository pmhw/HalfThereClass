/** 微信开发版（开发者工具 / 开发版预览）才为 true，体验版和正式版为 false */
function isDevMode() {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync();
    return info?.miniProgram?.envVersion === 'develop';
  } catch (err) {
    return false;
  }
}

function devKey() {
  if (!isDevMode()) return '';
  try {
    return require('../config/dev.js').key || '';
  } catch (err) {
    return '';
  }
}

module.exports = { isDevMode, devKey };
