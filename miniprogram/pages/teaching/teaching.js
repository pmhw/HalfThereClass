/** 授课已并入课表页，保留此页做旧入口跳转 */
Page({
  onShow() {
    wx.switchTab({ url: '/pages/schedule/schedule' });
  },
});
