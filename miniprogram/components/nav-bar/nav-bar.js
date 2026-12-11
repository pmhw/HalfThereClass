Component({
  properties: {
    title: { type: String, value: '' },
    bg: { type: String, value: '#ffffff' },
    /** 主界面路径，默认首页 Tab */
    homeUrl: { type: String, value: '/pages/index/index' },
    /** homeUrl 是否为 tabBar 页 */
    homeTab: { type: Boolean, value: true },
    /** 无法返回时的兜底：tab 或普通页 */
    fallbackUrl: { type: String, value: '/pages/index/index' },
    fallbackTab: { type: Boolean, value: true },
  },

  data: {
    padTop: 48,
    titleH: 32,
    side: 96,
  },

  lifetimes: {
    attached() {
      this.layout();
    },
  },

  pageLifetimes: {
    show() {
      this.layout();
    },
    resize() {
      this.layout();
    },
  },

  methods: {
    layout() {
      const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect();
      this.setData({
        padTop: menu.top || sys.statusBarHeight || 24,
        titleH: menu.height || 32,
        side: Math.max(24, (sys.windowWidth || 375) - menu.left + 12),
      });
    },

    onBack() {
      this.triggerEvent('back');
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack({ fail: () => this.goHome(true) });
        return;
      }
      this.goHome(true);
    },

    onHome() {
      this.triggerEvent('home');
      this.goHome(false);
    },

    goHome(useFallback) {
      const url = useFallback ? this.data.fallbackUrl : this.data.homeUrl;
      const isTab = useFallback ? this.data.fallbackTab : this.data.homeTab;
      if (!url) return;
      if (isTab) {
        wx.switchTab({ url, fail: () => wx.reLaunch({ url }) });
      } else {
        wx.reLaunch({ url });
      }
    },
  },
});
