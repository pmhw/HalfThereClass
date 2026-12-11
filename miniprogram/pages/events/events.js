const { get } = require('../../utils/request.js');
const tabSwipe = require('../../utils/tab-swipe.js');

const GRADES = ['全部', 'G3-5', 'G6-8', 'G9-10', 'G11-12'];
const MONTHS = [
  { id: 0, label: '全年' },
  { id: 1, label: '1月' },
  { id: 2, label: '2月' },
  { id: 3, label: '3月' },
  { id: 4, label: '4月' },
  { id: 5, label: '5月' },
  { id: 6, label: '6月' },
  { id: 7, label: '7月' },
  { id: 8, label: '8月' },
  { id: 9, label: '9月' },
  { id: 10, label: '10月' },
  { id: 11, label: '11月' },
  { id: 12, label: '12月' },
];
const CAT_ICON = {
  all: '/images/events/cat-all.png',
  math: '/images/events/cat-math.png',
  science: '/images/events/cat-science.png',
  cs: '/images/events/cat-cs.png',
  ai: '/images/events/cat-ai.png',
  other: '/images/events/cat-all.png',
};
const CATS = [
  { id: 'all', name: '全部', icon: CAT_ICON.all },
  { id: 'math', name: '数学', icon: CAT_ICON.math },
  { id: 'science', name: '科学', icon: CAT_ICON.science },
  { id: 'cs', name: '计算机', icon: CAT_ICON.cs },
  { id: 'ai', name: '综合/AI', icon: CAT_ICON.ai },
];

function withIcons(list) {
  return (list || []).map((item) => ({
    ...item,
    icon: CAT_ICON[item.category] || CAT_ICON.other,
  }));
}

Page({
  data: {
    tab: 'plan',
    grades: GRADES,
    grade: '全部',
    months: MONTHS,
    month: 0,
    viewMode: 'timeline',
    moments: [],
    loading: true,
    cats: CATS,
    cat: 'all',
    library: [],
    filteredLib: [],
    libLoading: false,
    padTop: 48,
    titleH: 32,
    side: 96,
    swipeX: 0,
    swipeStyle: '',
    winW: 375,
  },

  onLoad() {
    tabSwipe.attach(this, 1);
    const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({
      padTop: menu.top || sys.statusBarHeight || 24,
      titleH: menu.height || 32,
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
    tabSwipe.enter(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(1);
    this.loadMoments();
    this.loadLibrary();
  },

  onTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
  },

  onGrade(e) {
    const grade = e.currentTarget.dataset.grade;
    if (!grade || grade === this.data.grade) return;
    this.setData({ grade }, () => this.loadMoments());
  },

  onMonth(e) {
    const month = Number(e.currentTarget.dataset.month);
    if (!Number.isFinite(month) || month === this.data.month) return;
    this.setData({ month }, () => this.loadMoments());
  },

  onViewMode(e) {
    const viewMode = e.currentTarget.dataset.mode;
    if (!viewMode || viewMode === this.data.viewMode) return;
    this.setData({ viewMode });
  },

  onCat(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat) return;
    const filteredLib = cat === 'all'
      ? this.data.library
      : this.data.library.filter((item) => item.category === cat);
    this.setData({ cat, filteredLib });
  },

  async loadMoments() {
    this.setData({ loading: true });
    try {
      const query = {
        grade: this.data.grade === '全部' ? '' : this.data.grade,
      };
      if (this.data.month >= 1 && this.data.month <= 12) query.month = this.data.month;
      const data = await get('/events/moments', query, { silent: true });
      this.setData({ moments: (data && data.list) || [], loading: false });
    } catch (err) {
      this.setData({ moments: [], loading: false });
    }
  },

  async loadLibrary() {
    this.setData({ libLoading: true });
    try {
      const data = await get('/events/contests', {}, { silent: true });
      const library = withIcons((data && data.list) || []);
      const cat = this.data.cat;
      const filteredLib = cat === 'all' ? library : library.filter((item) => item.category === cat);
      this.setData({ library, filteredLib, libLoading: false });
    } catch (err) {
      this.setData({ library: [], filteredLib: [], libLoading: false });
    }
  },

  openContest(e) {
    const slug = e.currentTarget.dataset.slug;
    if (!slug) {
      wx.showToast({ title: '暂无详情', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: `/pages/event-detail/event-detail?slug=${encodeURIComponent(slug)}` });
  },

  openMoment(e) {
    const slug = e.currentTarget.dataset.slug;
    if (!slug) {
      wx.showToast({ title: '暂无详情', icon: 'none' });
      return;
    }
    this.openContest({ currentTarget: { dataset: { slug } } });
  },

  comingSoon() {
    wx.showToast({ title: '即将开放', icon: 'none' });
  },
});
