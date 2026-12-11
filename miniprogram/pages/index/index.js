const courseService = require('../../services/course.js');
const util = require('../../utils/util.js');
const tabSwipe = require('../../utils/tab-swipe.js');
const { get } = require('../../utils/request.js');

function greet() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function remainText(startTime) {
  if (!startTime) return '';
  const [hour, minute] = startTime.split(':').map(Number);
  const target = new Date();
  target.setHours(hour, minute, 0, 0);
  const diff = target - new Date();
  if (diff <= 0) return '已到上课时间';
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  if (h > 0 && m > 0) return `距离上课 ${h}小时${m}分钟`;
  if (h > 0) return `距离上课 ${h}小时`;
  return `距离上课 ${m}分钟`;
}

function decorate(list) {
  const weeks = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const tones = ['blue', 'purple', 'cyan'];
  return (list || []).filter((item) => item && !item.teacherId && item.openGrab).map((item, index) => {
    const span = [item.startTime, item.endTime].filter(Boolean).join(' - ');
    const when = [weeks[item.weekday] || '', span].filter(Boolean).join(' ');
    return {
      ...item,
      initial: (item.title || '课').slice(0, 1),
      tone: tones[index % tones.length],
      when,
    };
  });
}

Page({
  data: {
    greet: '',
    name: '老师',
    today: null,
    remain: '',
    recommend: [],
    events: [],
    loading: true,
    skel: [1, 2, 3],
    padTop: 48,
    titleH: 32,
    navH: 88,
    swipeX: 0,
    swipeStyle: '',
  },

  onLoad() {
    tabSwipe.attach(this, 0);
    const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const menu = wx.getMenuButtonBoundingClientRect();
    const padTop = menu.top || sys.statusBarHeight || 24;
    const titleH = menu.height || 32;
    this.setData({ padTop, titleH, navH: padTop + titleH + 10 });
  },

  onSwipeCommit(payload) {
    tabSwipe.commit(this, payload);
  },

  onSwipeReset() {
    tabSwipe.reset(this);
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(0);
    const user = wx.getStorageSync('userInfo') || {};
    this.setData({ greet: greet(), name: user.nickname || '老师' });
    tabSwipe.afterEnter(this, () => this.load());
  },

  async load() {
    try {
      const [today, recommend, eventData] = await Promise.all([
        courseService.getToday().catch(() => null),
        courseService.getRecommendCourses(12).catch(() => []),
        get('/events/moments', { upcoming: 1, limit: 3 }, { silent: true }).catch(() => null),
      ]);
      const mine = ((today && today.courses) || []).filter((item) => item.isMine);
      const next = mine[0] || null;
      this.setData({
        today: today
          ? { ...today, courses: mine, next, total: mine.length }
          : null,
        remain: next ? remainText(next.startTime) : '',
        recommend: decorate(recommend),
        events: (eventData && eventData.list) || [],
        loading: false,
      });
    } catch (err) {
      console.error(err);
      this.setData({ loading: false });
    }
  },

  goNext() {
    const next = this.data.today && this.data.today.next;
    if (!next) return;
    wx.navigateTo({ url: `/pages/course-detail/course-detail?id=${next.id}` });
  },

  goAdjust() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/adjust/adjust' });
  },

  goCourse() { wx.navigateTo({ url: '/pages/course-list/course-list' }); },
  openCourse(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/course-detail/course-detail?id=${id}` });
  },
  onBell() {
    wx.showToast({ title: '暂无新消息', icon: 'none' });
  },

  onShareAppMessage() {
    return {
      title: '诺维思 · 好的教育从每一堂课开始',
      path: '/pages/index/index',
    };
  },

  onShareTimeline() {
    return {
      title: '诺维思 · 好的教育从每一堂课开始',
    };
  },
  goTeach() {
    wx.setStorageSync('scheduleTab', 'teach');
    wx.switchTab({ url: '/pages/schedule/schedule' });
  },
  goSchedule() {
    wx.setStorageSync('scheduleTab', 'cal');
    wx.switchTab({ url: '/pages/schedule/schedule' });
  },
  goServices() { wx.switchTab({ url: '/pages/services/services' }); },
  goEvents() { wx.switchTab({ url: '/pages/events/events' }); },
  openEvent(e) {
    const slug = e.currentTarget.dataset.slug;
    if (slug) {
      wx.navigateTo({ url: `/pages/event-detail/event-detail?slug=${encodeURIComponent(slug)}` });
      return;
    }
    this.goEvents();
  },
  goMy() { wx.switchTab({ url: '/pages/my/my' }); },
  goCert() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/certify/certify' });
  },
});
