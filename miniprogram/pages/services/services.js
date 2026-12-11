const { get } = require('../../utils/request.js');
const config = require('../../config/index.js');
const tabSwipe = require('../../utils/tab-swipe.js');

const GROUP_ICONS = [
  '/images/ui/ico-edu.png',
  '/images/ui/ico-book.png',
  '/images/ui/ico-award.png',
  '/images/ui/ico-course.png',
  '/images/ui/ico-list.png',
  '/images/ui/ico-file.png',
];

const CAMP_ITEM = {
  title: 'AI科研与跨学科创新实践营',
  type: 'link',
  url: '/m/camp',
  subtitle: '3 天 · 6 小时 · 点击查看完整方案',
  cover: '/images/camp-cover.jpg',
};

function defaultGroups() {
  return [
    {
      id: -1,
      name: '夏校冬校',
      icon: GROUP_ICONS[0],
      links: [{ ...CAMP_ITEM, id: -101, groupId: -1 }],
    },
  ];
}

function resolveAsset(url) {
  const u = String(url || '');
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/images/')) return u;
  const origin = (config.origin || '').replace(/\/$/, '');
  return `${origin}${u.startsWith('/') ? u : `/${u}`}`;
}

function resolveCover(item) {
  const cover = resolveAsset(item && item.cover);
  if (cover) return cover;
  if (item && (item.title === CAMP_ITEM.title || item.url === CAMP_ITEM.url)) {
    return CAMP_ITEM.cover;
  }
  return '';
}

function resolveOpenUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  const origin = (config.origin || '').replace(/\/$/, '');
  return `${origin}${u.startsWith('/') ? u : `/${u}`}`;
}

function decorateGroups(raw) {
  return (raw || []).map((g, index) => ({
    id: g.id,
    name: g.name,
    icon: GROUP_ICONS[index % GROUP_ICONS.length],
    links: (g.links || []).map((item) => ({
      ...item,
      cover: resolveCover(item),
      type: item.type === 'article' ? 'article' : 'link',
    })),
  }));
}

Page({
  data: {
    loading: true,
    groups: [],
    activeId: null,
    activeName: '',
    links: [],
    filtered: [],
    keyword: '',
    padTop: 48,
    side: 96,
    swipeX: 0,
    swipeStyle: '',
  },

  onLoad() {
    tabSwipe.attach(this, 2);
    const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({
      padTop: menu.top || sys.statusBarHeight || 24,
      side: Math.max(24, (sys.windowWidth || 375) - menu.left + 12),
    });
  },

  onSwipeCommit(payload) {
    tabSwipe.commit(this, payload);
  },

  onSwipeReset() {
    tabSwipe.reset(this);
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(2);
    tabSwipe.afterEnter(this, () => this.load());
  },

  applyFilter() {
    const kw = String(this.data.keyword || '').trim().toLowerCase();
    const links = this.data.links || [];
    const filtered = !kw
      ? links
      : links.filter((item) => {
          const blob = `${item.title || ''} ${item.subtitle || ''}`.toLowerCase();
          return blob.includes(kw);
        });
    this.setData({ filtered });
  },

  setActive(group) {
    this.setData({
      activeId: group ? group.id : null,
      activeName: group ? group.name : '',
      links: group ? group.links || [] : [],
    });
    this.applyFilter();
  },

  async load() {
    this.setData({ loading: true });
    let groups = [];
    try {
      const data = await get('/services/nav', {}, { silent: true });
      groups = decorateGroups((data && data.groups) || []);
    } catch (err) {
      groups = [];
    }
    if (!groups.length) groups = decorateGroups(defaultGroups());

    const keep = groups.find((item) => item.id === this.data.activeId);
    const active = keep || groups[0] || null;
    this.setData({
      groups,
      loading: false,
    });
    this.setActive(active);
  },

  onGroup(e) {
    const id = Number(e.currentTarget.dataset.id);
    const group = (this.data.groups || []).find((item) => item.id === id);
    if (!group) return;
    this.setData({ keyword: '' });
    this.setActive(group);
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value || '' });
    this.applyFilter();
  },

  openItem(e) {
    const { id, type, url, title } = e.currentTarget.dataset;
    if (type === 'article') {
      wx.navigateTo({ url: `/pages/service-article/service-article?id=${id}` });
      return;
    }
    const openUrl = resolveOpenUrl(url);
    if (!openUrl) {
      wx.showToast({ title: '链接无效', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/pages/webview/webview?url=${encodeURIComponent(openUrl)}&title=${encodeURIComponent(title || '服务')}`,
    });
  },
});
