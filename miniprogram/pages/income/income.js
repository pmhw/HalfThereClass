const { get } = require('../../utils/request.js');
const util = require('../../utils/util.js');

Page({
  data: {
    loading: true,
    totalSessions: 0,
    totalAmount: '',
    totalOpen: 0,
    semesters: [],
  },

  onShow() {
    if (!util.requireLogin()) return;
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const data = await get('/teacher/teaching-stats');
      const semesters = (data && data.semesters) || [];
      this.setData({
        loading: false,
        totalSessions: data?.totalSessions || 0,
        totalOpen: data?.totalOpen || 0,
        totalAmount: data?.totalAmount != null ? Number(data.totalAmount).toFixed(2) : '',
        semesters: semesters.map((item) => ({
          ...item,
          open: true,
          amountText: item.amount != null ? Number(item.amount).toFixed(2) : '',
        })),
      });
    } catch (err) {
      this.setData({
        loading: false,
        totalSessions: 0,
        totalAmount: '',
        totalOpen: 0,
        semesters: [],
      });
    }
  },

  toggleSem(e) {
    const id = e.currentTarget.dataset.id;
    const key = id == null || id === '' ? 'none' : String(id);
    const semesters = (this.data.semesters || []).map((item) => {
      const itemKey = item.id == null ? 'none' : String(item.id);
      if (itemKey !== key) return item;
      return { ...item, open: !item.open };
    });
    this.setData({ semesters });
  },
});
