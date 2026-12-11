const { get } = require('../../utils/request');
const config = require('../../config/index');

function resolveAsset(url) {
  const u = String(url || '');
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/images/')) return u;
  const origin = (config.origin || '').replace(/\/$/, '');
  return `${origin}${u.startsWith('/') ? u : `/${u}`}`;
}

function absolutizeHtml(html) {
  const origin = (config.origin || '').replace(/\/$/, '');
  if (!origin) return String(html || '');
  return String(html || '').replace(
    /(src=["'])(\/[^"']+)/gi,
    (_, prefix, path) => `${prefix}${origin}${path}`,
  );
}

Page({
  data: {
    loading: true,
    ready: false,
    articleId: 0,
    title: '',
    navTitle: '服务详情',
    subtitle: '',
    cover: '',
    groupName: '',
    html: '',
    error: '',
  },

  onLoad(query) {
    const id = Number(query.id || 0);
    if (!id) {
      this.setData({ loading: false, error: '缺少文章 ID' });
      return;
    }
    this.setData({ articleId: id });
    this.loadArticle(id);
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
    const id = this.data.articleId;
    return {
      title: this.data.title || '服务详情',
      path: `/pages/service-article/service-article?id=${id}`,
      imageUrl: this.data.cover || '',
    };
  },

  onShareTimeline() {
    const id = this.data.articleId;
    return {
      title: this.data.title || '服务详情',
      query: `id=${id}`,
      imageUrl: this.data.cover || '',
    };
  },

  async loadArticle(id) {
    this.setData({ loading: true, error: '' });
    try {
      const data = await get(`/services/items/${id}`, {}, { silent: true });
      if (!data || data.type !== 'article') {
        this.setData({ loading: false, ready: false, error: '这不是文章内容' });
        return;
      }
      const title = data.title || '服务详情';
      this.setData({
        loading: false,
        ready: true,
        title,
        navTitle: title,
        subtitle: data.subtitle || '',
        cover: resolveAsset(data.cover),
        groupName: data.groupName || '',
        html: absolutizeHtml(data.contentHtml || ''),
      });
    } catch (e) {
      this.setData({
        loading: false,
        ready: false,
        error: (e && e.message) || '加载失败',
      });
    }
  },
});
