const courseService = require('../../services/course.js');
const util = require('../../utils/util.js');
const { get } = require('../../utils/request.js');
const tabSwipe = require('../../utils/tab-swipe.js');

function pad(n) {
  return `${n}`.padStart(2, '0');
}

function hoursOf(start, end) {
  if (!start || !end) return '';
  const toMin = (value) => {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + (minute || 0);
  };
  const mins = toMin(end) - toMin(start);
  if (!(mins > 0)) return '';
  const hours = mins / 60;
  return Number.isInteger(hours) ? `${hours}小时` : `${Math.round(hours * 10) / 10}小时`;
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function weekdayOf(date) {
  const value = new Date(`${date}T12:00:00`);
  const day = value.getDay();
  return day === 0 ? 7 : day;
}

function markOf(title) {
  const pairs = [['数学', '数'], ['英语', '英'], ['语文', '语'], ['物理', '物'], ['化学', '化'], ['生物', '生'], ['历史', '史'], ['地理', '地'], ['科学', '科']];
  const text = title || '';
  for (let i = 0; i < pairs.length; i += 1) {
    if (text.includes(pairs[i][0])) return { initial: pairs[i][1], tone: i % 2 === 0 ? 'blue' : 'purple' };
  }
  return { initial: text.slice(0, 1) || '课', tone: 'blue' };
}

function decorate(list, date) {
  const weekday = weekdayOf(date);
  return (list || []).filter((item) => item.locked || !item.weekday || item.weekday === weekday).map((item) => {
    const mark = markOf(item.title);
    const when = [item.startTime, item.endTime].filter(Boolean).join(' - ');
    const place = [item.school, item.gradeLabel].filter(Boolean).join(' · ');
    return {
      ...item,
      ...mark,
      when: when || '时间待定',
      place: place || '学校待定',
      room: item.classroom || '教室待定',
    };
  });
}

Page({
  data: {
    tab: 'cal',
    year: 2026,
    month: 9,
    title: '',
    cells: [],
    selected: '',
    visible: [],
    sessions: [],
    marks: [],
    selectedMark: '',
    weekLabels: ['一', '二', '三', '四', '五', '六', '日'],
    loggedIn: false,
    certified: false,
    lockedCount: 0,
    list: [],
    shown: [],
    date: '',
    dateLabel: '今日',
    swipeX: 0,
    swipeStyle: '',
  },

  onLoad(query) {
    tabSwipe.attach(this, 3);
    if (query && query.tab === 'teach') this.setData({ tab: 'teach' });
  },

  onSwipeCommit(payload) {
    tabSwipe.commit(this, payload);
  },

  onSwipeReset() {
    tabSwipe.reset(this);
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(3);
    const preferred = wx.getStorageSync('scheduleTab');
    if (preferred === 'teach' || preferred === 'cal') {
      wx.removeStorageSync('scheduleTab');
      this.setData({ tab: preferred });
    }
    const loggedIn = util.checkLogin();
    const date = this.data.date || todayKey();
    this.setData({
      loggedIn,
      date,
      dateLabel: date === todayKey() ? '今日' : `${date.slice(5, 7)}月${date.slice(8)}日`,
    });
    wx.setNavigationBarTitle({ title: loggedIn ? '课表' : '登录' });
    if (!loggedIn) {
      tabSwipe.enter(this);
      return;
    }
    tabSwipe.afterEnter(this, () => {
      if (this.data.tab === 'teach') this.loadTeach();
      else this.bootCal();
    });
  },

  onAuthed() {
    this.onShow();
  },

  onTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
    if (tab === 'teach') this.loadTeach();
    else this.bootCal();
  },

  bootCal() {
    const now = new Date();
    const year = this.data.year && this.data.sessions.length ? this.data.year : now.getFullYear();
    const month = this.data.month && this.data.sessions.length ? this.data.month : now.getMonth() + 1;
    const selected = this.data.selected || `${year}-${pad(month)}-${pad(now.getDate())}`;
    this.setData({ year, month, selected }, () => this.load());
  },

  async load() {
    const { year, month } = this.data;
    try {
      const calendar = await courseService.getCalendar(`${year}-${pad(month)}`);
      let sessions = (calendar.sessions || []).filter((item) => item.isMine);
      if (!calendar.generated) {
        const courses = await courseService.getSchedule();
        sessions = this.expandWeekly((courses || []).filter((item) => item.isMine), year, month);
      }
      this.setData({ title: `${year}年${month}月`, sessions, marks: calendar.marks || [] }, () => this.paint());
    } catch (err) {
      console.error(err);
    }
  },

  loadTeach() {
    get('/teacher/courses').then((data) => {
      const list = (data && data.list) || [];
      const lockedCount = list.filter((item) => item.locked).length;
      this.setData({
        certified: !!(data && data.certified),
        lockedCount,
        list,
        shown: decorate(list, this.data.date || todayKey()),
      });
    }).catch(() => {});
  },

  expandWeekly(courses, year, month) {
    const days = new Date(year, month, 0).getDate();
    const rows = [];
    for (let day = 1; day <= days; day += 1) {
      const date = new Date(year, month - 1, day);
      const weekday = date.getDay() === 0 ? 7 : date.getDay();
      const key = `${year}-${pad(month)}-${pad(day)}`;
      courses.filter((item) => item.weekday === weekday).forEach((item) => {
        rows.push({
          id: `${item.id}-${key}`,
          courseId: item.id,
          date: key,
          startTime: item.startTime || '',
          endTime: item.endTime || '',
          title: item.title || '',
          school: item.school || '',
          classroom: item.classroom || '',
          gradeLabel: item.gradeLabel || '',
          isMine: item.isMine,
          label: '每周',
          status: 'scheduled',
          note: '',
        });
      });
    }
    return rows;
  },

  paint() {
    const { year, month, sessions, selected, marks } = this.data;
    const markMap = {};
    (marks || []).forEach((item) => { markMap[item.date] = item; });
    const first = new Date(year, month - 1, 1);
    const lead = first.getDay() === 0 ? 6 : first.getDay() - 1;
    const count = new Date(year, month, 0).getDate();
    const cells = [];
    for (let i = 0; i < lead; i += 1) cells.push({ key: `e${i}`, empty: true });
    for (let day = 1; day <= count; day += 1) {
      const date = `${year}-${pad(month)}-${pad(day)}`;
      const items = sessions.filter((item) => item.date === date);
      const active = items.filter((item) => item.status === 'scheduled' || item.status === 'observe');
      const mark = markMap[date] || {};
      cells.push({
        key: date,
        date,
        day,
        count: items.length,
        off: items.length > 0 && active.length === 0,
        on: date === selected,
        holiday: mark.name || '',
        rest: !!mark.rest,
        work: !!mark.work,
      });
    }
    const picked = markMap[selected];
    const selectedMark = picked
      ? `${picked.name || '节假日'}${picked.work ? ' · 班' : picked.rest ? ' · 休' : ''}`
      : '';
    this.setData({
      cells,
      selectedMark,
      visible: sessions.filter((item) => item.date === selected).map((item) => {
        const school = item.school || '';
        const gradeLabel = item.gradeLabel || '';
        const classroom = item.classroom || '';
        const place = [school, gradeLabel].filter(Boolean).join(' · ');
        return {
          ...item,
          school,
          gradeLabel,
          classroom,
          note: item.note || '',
          startTime: item.startTime || '',
          endTime: item.endTime || '',
          place: place || '学校待定',
          room: classroom || '',
          hours: hoursOf(item.startTime, item.endTime),
        };
      }),
    });
  },

  shift(delta) {
    let { year, month } = this.data;
    month += delta;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    if (month > 12) {
      month = 1;
      year += 1;
    }
    this.setData({ year, month, selected: `${year}-${pad(month)}-01` }, () => this.load());
  },

  prev() { this.shift(-1); },
  next() { this.shift(1); },

  onDay(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    this.setData({ selected: date }, () => this.paint());
  },

  onDate(e) {
    const date = e.detail.value;
    this.setData({
      date,
      dateLabel: date === todayKey() ? '今日' : `${date.slice(5, 7)}月${date.slice(8)}日`,
      shown: decorate(this.data.list, date),
    });
  },

  goContract() {
    wx.navigateTo({ url: '/pages/contract/contract' });
  },

  open(e) {
    wx.navigateTo({ url: `/pages/course-detail/course-detail?id=${e.currentTarget.dataset.id}` });
  },

  openTeach(e) {
    const id = e.currentTarget.dataset.id;
    const locked = e.currentTarget.dataset.locked;
    if (locked) {
      wx.navigateTo({ url: '/pages/contract/contract' });
      return;
    }
    if (!id) return;
    wx.navigateTo({ url: `/pages/course-detail/course-detail?id=${id}` });
  },
});
