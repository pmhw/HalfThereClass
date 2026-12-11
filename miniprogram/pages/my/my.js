const userService = require('../../services/user.js');
const authService = require('../../services/auth.js');
const store = require('../../store/index.js');
const { get } = require('../../utils/request.js');
const config = require('../../config/index.js');
const util = require('../../utils/util.js');
const tabSwipe = require('../../utils/tab-swipe.js');
const { isDevMode, devKey } = require('../../utils/dev-mode.js');

Page({
  data: {
    isLogin: false,
    userInfo: null,
    cert: null,
    avatarText: '师',
    roleLabel: '学生',
    phoneMasked: '',
    needSignContract: false,
    hasContract: false,
    summary: { total: 0, month: 0, ratingText: '—' },
    padTop: 48,
    titleH: 32,
    side: 96,
    showBind: false,
    bindEditing: false,
    boundPhone: '',
    bindSame: false,
    bindPhone: '',
    bindCode: '',
    sending: false,
    binding: false,
    cooldown: 0,
    devMode: false,
    devImpersonating: false,
    devOpen: false,
    devKeyword: '',
    devList: [],
    devLoading: false,
    swipeX: 0,
    swipeStyle: '',
  },

  onLoad() {
    tabSwipe.attach(this, 4);
    const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({
      padTop: menu.top || sys.statusBarHeight || 24,
      titleH: menu.height || 32,
      side: Math.max(24, (sys.windowWidth || 375) - menu.left + 12),
    });
  },

  onUnload() {
    this.clearDataTimer();
  },

  roleOf(user) {
    const role = (user && user.role) || 'user';
    if (role === 'teacher' || role === 'admin') return '教师';
    return '学生';
  },

  maskPhone(phone) {
    const p = String(phone || '');
    if (p.length < 7) return p;
    return `${p.slice(0, 3)}****${p.slice(-4)}`;
  },

  applyUser(userInfo) {
    const next = userInfo || null;
    const certName = (this.data.cert && this.data.cert.realName) || (next && next.certRealName) || '';
    const name = certName || (next && next.nickname) || '师';
    this.setData({
      userInfo: next,
      avatarText: name.slice(0, 1),
      roleLabel: this.roleOf(next),
      phoneMasked: this.maskPhone(next && next.phone),
    });
  },

  onSwipeCommit(payload) {
    tabSwipe.commit(this, payload);
  },

  onSwipeReset() {
    tabSwipe.reset(this);
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setSelected(4);
    const isLogin = util.checkLogin();
    const userInfo = wx.getStorageSync('userInfo') || null;
    if (userInfo && userInfo.avatar && !/^https?:/.test(userInfo.avatar)) {
      userInfo.avatar = `${config.origin}${userInfo.avatar}`;
    }
    this.setData({
      isLogin,
      devMode: isDevMode(),
      devImpersonating: !!wx.getStorageSync('devOriginToken'),
    });
    this.applyUser(userInfo);
    tabSwipe.afterEnter(this, () => {
      if (isLogin) this.load();
    });
  },

  openDevSwitch() {
    if (!isDevMode()) return;
    this.setData({ devOpen: true, devKeyword: '', devList: [] });
    this.searchDevTeachers();
  },

  closeDevSwitch() {
    this.setData({ devOpen: false });
  },

  onDevKeyword(e) {
    this.setData({ devKeyword: e.detail.value || '' });
  },

  async searchDevTeachers() {
    if (!isDevMode()) return;
    const key = devKey();
    if (!key) {
      wx.showToast({ title: '缺少开发密钥', icon: 'none' });
      return;
    }
    this.setData({ devLoading: true });
    try {
      const list = await authService.devTeachers(key, this.data.devKeyword);
      this.setData({ devList: list || [], devLoading: false });
    } catch (err) {
      this.setData({ devLoading: false, devList: [] });
      wx.showToast({ title: (err && err.message) || '服务端未开启开发切换', icon: 'none' });
    }
  },

  async switchDevTeacher(e) {
    const id = Number(e.currentTarget.dataset.id);
    const name = e.currentTarget.dataset.name || '老师';
    const key = devKey();
    if (!id || !key) return;
    wx.showLoading({ title: '切换中', mask: true });
    try {
      const result = await authService.devSwitch(key, id);
      if (!wx.getStorageSync('devOriginToken')) {
        wx.setStorageSync('devOriginToken', wx.getStorageSync('token') || '');
        wx.setStorageSync('devOriginUser', wx.getStorageSync('userInfo') || null);
      }
      store.commit('SET_TOKEN', result.token);
      store.commit('SET_USER_INFO', result.user);
      wx.hideLoading();
      this.setData({ devOpen: false, devImpersonating: true });
      wx.showToast({ title: `已切换为${name}`, icon: 'none' });
      this.onShow();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '切换失败', icon: 'none' });
    }
  },

  noop() {},

  restoreDevAccount() {
    const token = wx.getStorageSync('devOriginToken') || '';
    const user = wx.getStorageSync('devOriginUser') || null;
    wx.removeStorageSync('devOriginToken');
    wx.removeStorageSync('devOriginUser');
    if (!token) {
      store.commit('CLEAR_USER');
      this.setData({ devImpersonating: false, isLogin: false });
      wx.showToast({ title: '已退出模拟，请重新登录', icon: 'none' });
      return;
    }
    store.commit('SET_TOKEN', token);
    store.commit('SET_USER_INFO', user);
    this.setData({ devImpersonating: false, devOpen: false });
    wx.showToast({ title: '已回到原账号', icon: 'none' });
    this.onShow();
  },

  async load() {
    try {
      const [cert, summary, profile] = await Promise.all([
        userService.getCert(),
        get('/teacher/summary').catch(() => ({ total: 0, month: 0, rating: null })),
        get('/user/profile').catch(() => null),
      ]);
      if (profile) {
        const next = {
          ...(wx.getStorageSync('userInfo') || {}),
          ...profile,
          avatar: authService.assetUrl(profile.avatar || (wx.getStorageSync('userInfo') || {}).avatar),
        };
        store.commit('SET_USER_INFO', next);
        this.applyUser(next);
      }
      const needSignContract = !!(cert && cert.status === 'approved' && (cert.contractDue || cert.contractPending || !cert.contractSigned));
      const hasContract = !!(cert && (cert.contractSigned || (cert.history && cert.history.length)));
      const shown = (cert && cert.realName)
        || (profile && profile.certRealName)
        || ((wx.getStorageSync('userInfo') || {}).nickname)
        || '师';
      this.setData({
        cert,
        avatarText: String(shown).slice(0, 1),
        needSignContract,
        hasContract,
        summary: {
          total: summary.total || 0,
          month: summary.month || 0,
          ratingText: summary.rating == null ? '—' : String(summary.rating),
        },
      });
    } catch (err) {
      console.error(err);
    }
  },

  openBindPhone() {
    if (!util.requireLogin()) return;
    const phone = String((this.data.userInfo && this.data.userInfo.phone) || '');
    this.setData({
      showBind: true,
      bindEditing: !!phone,
      boundPhone: phone,
      bindPhone: phone,
      bindSame: !!phone,
      bindCode: '',
    });
  },

  closeBindPhone() {
    this.setData({ showBind: false });
  },

  noop() {},

  onBindPhoneInput(e) {
    const bindPhone = String(e.detail.value || '').replace(/\D/g, '').slice(0, 11);
    const bound = this.data.boundPhone || '';
    this.setData({ bindPhone, bindSame: !!bound && bindPhone === bound });
  },

  onBindCodeInput(e) {
    this.setData({ bindCode: String(e.detail.value || '').replace(/\D/g, '').slice(0, 6) });
  },

  clearDataTimer() {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  },

  startCooldown(seconds = 60) {
    this.clearDataTimer();
    this.setData({ cooldown: seconds });
    this.cooldownTimer = setInterval(() => {
      const next = Math.max(0, (this.data.cooldown || 0) - 1);
      this.setData({ cooldown: next });
      if (next <= 0) this.clearDataTimer();
    }, 1000);
  },

  async sendBindCode() {
    const phone = this.data.bindPhone;
    if (this.data.bindSame) {
      wx.showToast({ title: '与当前手机号相同', icon: 'none' });
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请输入正确手机号', icon: 'none' });
      return;
    }
    this.setData({ sending: true });
    try {
      const res = await authService.sendBindPhoneCode(phone);
      this.startCooldown((res && res.cooldown) || 60);
      wx.showToast({ title: '验证码已发送', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '发送失败', icon: 'none' });
    } finally {
      this.setData({ sending: false });
    }
  },

  async submitBindPhone() {
    const { bindPhone: phone, bindCode: code } = this.data;
    if (this.data.bindSame) {
      wx.showToast({ title: '请先修改为新手机号', icon: 'none' });
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请输入正确手机号', icon: 'none' });
      return;
    }
    if (!code || code.length < 4) {
      wx.showToast({ title: '请输入验证码', icon: 'none' });
      return;
    }
    this.setData({ binding: true });
    try {
      const res = await authService.bindPhone(phone, code);
      const user = res.user || {};
      const next = {
        ...(wx.getStorageSync('userInfo') || {}),
        ...user,
        avatar: authService.assetUrl(user.avatar),
      };
      if (res.token) store.commit('SET_TOKEN', res.token);
      store.commit('SET_USER_INFO', next);
      this.applyUser(next);
      const wasEdit = this.data.bindEditing;
      this.setData({ showBind: false, bindCode: '', bindEditing: false });
      wx.showToast({ title: wasEdit ? '修改成功' : '绑定成功', icon: 'success' });
      this.load();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '绑定失败', icon: 'none' });
    } finally {
      this.setData({ binding: false });
    }
  },

  goCert() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/certify/certify' });
  },
  goContract() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/contract/contract' });
  },
  goSchedule() {
    wx.setStorageSync('scheduleTab', 'cal');
    wx.switchTab({ url: '/pages/schedule/schedule' });
  },
  goTeaching() {
    wx.setStorageSync('scheduleTab', 'teach');
    wx.switchTab({ url: '/pages/schedule/schedule' });
  },
  goIncome() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/income/income' });
  },
  goReimburse() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/reimburse/reimburse' });
  },
  goProfile() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/profile/profile' });
  },
  goAdjust() {
    if (!util.requireLogin()) return;
    wx.navigateTo({ url: '/pages/adjust/adjust' });
  },
  goCourses() { wx.navigateTo({ url: '/pages/course-list/course-list' }); },

  logout() {
    const app = getApp();
    app.logout();
    this.setData({ isLogin: false, userInfo: null, cert: null, showBind: false });
  },
});
