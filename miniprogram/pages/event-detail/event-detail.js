const { get } = require('../../utils/request.js');

function favKey(slug) {
  return `event_fav_${slug || ''}`;
}

Page({
  data: {
    loading: true,
    ready: false,
    error: '',
    slug: '',
    tab: 'intro',
    fav: false,
    detail: null,
  },

  onLoad(query) {
    const slug = decodeURIComponent(query.slug || query.id || '');
    if (!slug) {
      this.setData({ loading: false, error: '缺少竞赛标识' });
      return;
    }
    this.setData({ slug });
    this.loadDetail(slug);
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
    const d = this.data.detail || {};
    return {
      title: d.title || '竞赛详情',
      path: `/pages/event-detail/event-detail?slug=${encodeURIComponent(this.data.slug)}`,
    };
  },

  onShareTimeline() {
    const d = this.data.detail || {};
    return {
      title: d.title || '竞赛详情',
      query: `slug=${encodeURIComponent(this.data.slug)}`,
    };
  },

  async loadDetail(slug) {
    this.setData({ loading: true, error: '' });
    try {
      const detail = await get(`/events/contests/${encodeURIComponent(slug)}`, {}, { silent: true });
      const fav = !!wx.getStorageSync(favKey(detail.slug || slug));
      this.setData({
        detail,
        fav,
        tab: 'intro',
        loading: false,
        ready: true,
      });
    } catch (err) {
      this.setData({
        loading: false,
        ready: false,
        error: (err && err.message) || '加载失败',
      });
    }
  },

  onTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
  },

  toggleFav() {
    const slug = (this.data.detail && this.data.detail.slug) || this.data.slug;
    if (!slug) return;
    const next = !this.data.fav;
    if (next) wx.setStorageSync(favKey(slug), 1);
    else wx.removeStorageSync(favKey(slug));
    this.setData({ fav: next });
    wx.showToast({ title: next ? '已收藏' : '已取消', icon: 'none' });
  },

  onRegister() {
    const detail = this.data.detail;
    if (!detail || detail.ctaDisabled) return;
    const url = String(detail.registerUrl || '').trim();
    if (/^https?:\/\//i.test(url)) {
      wx.navigateTo({
        url: `/pages/webview/webview?url=${encodeURIComponent(url)}&title=${encodeURIComponent(detail.title || '报名')}`,
      });
      return;
    }
    wx.showToast({ title: '请联系顾问报名', icon: 'none' });
  },
});
