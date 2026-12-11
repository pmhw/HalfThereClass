Page({
  data: {
    url: '',
    title: '服务',
    sharePath: '',
  },

  onLoad(query) {
    const title = decodeURIComponent(query.title || '');
    if (title) {
      wx.setNavigationBarTitle({ title });
      this.setData({ title });
    }

    const url = decodeURIComponent(query.url || '');
    if (!/^https?:\/\//i.test(url)) {
      wx.showToast({ title: '链接无效', icon: 'none' });
      setTimeout(() => wx.navigateBack({ fail() {} }), 400);
      return;
    }
    const sharePath = `/pages/webview/webview?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title || '服务')}`;
    this.setData({ url, sharePath });
  },

  onShow() {
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
    }
  },

  onShareAppMessage() {
    return {
      title: this.data.title || '服务',
      path: this.data.sharePath || '/pages/services/services',
    };
  },

  onShareTimeline() {
    const url = this.data.url || '';
    const title = this.data.title || '服务';
    return {
      title,
      query: `url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`,
    };
  },
});
