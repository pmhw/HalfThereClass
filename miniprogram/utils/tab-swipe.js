/** Tab 左右滑：跟手反馈；松手立刻切页；新页短距滑入，避免白屏 */

const TAB_PATHS = [
  '/pages/index/index',
  '/pages/events/events',
  '/pages/services/services',
  '/pages/schedule/schedule',
  '/pages/my/my',
];

const DIR_KEY = 'tabSwipeDir';

function windowWidth() {
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    return info.windowWidth || 375;
  } catch (err) {
    return 375;
  }
}

function markDir(dir) {
  wx.setStorageSync(DIR_KEY, dir > 0 ? 1 : -1);
}

function takeDir() {
  const dir = Number(wx.getStorageSync(DIR_KEY) || 0);
  if (dir) wx.removeStorageSync(DIR_KEY);
  return dir;
}

function nudge(page, cmd) {
  page.setData({ swipeCmd: cmd });
}

/** @returns {boolean} 是否正在播进入动画 */
function playEnter(page) {
  page._swipeGoing = false;
  const dir = takeDir();
  if (!dir) {
    nudge(page, { cmd: 'clear', t: Date.now() });
    return false;
  }
  nudge(page, { cmd: 'enter', dir, t: Date.now() });
  return true;
}

function switchNow(page, url) {
  wx.switchTab({
    url,
    fail() {
      page._swipeGoing = false;
      nudge(page, { cmd: 'clear', t: Date.now() });
    },
  });
}

function go(page, dir, url) {
  if (page._swipeGoing || !url) return;
  page._swipeGoing = true;
  markDir(dir);
  switchNow(page, url);
}

function commit(page, payload) {
  const dir = Number(payload && payload.dir);
  if (dir !== 1 && dir !== -1) return;
  const next = page._tabIndex + dir;
  if (next < 0 || next >= TAB_PATHS.length) return;
  if (page._swipeGoing) return;
  page._swipeGoing = true;
  markDir(dir);
  switchNow(page, TAB_PATHS[next]);
}

function reset(page) {
  page._swipeGoing = false;
}

function afterEnter(page, fn, wait = 280) {
  if (typeof fn !== 'function') return;
  if (page._enterTimer) {
    clearTimeout(page._enterTimer);
    page._enterTimer = null;
  }
  const animating = playEnter(page);
  if (!animating) {
    fn();
    return;
  }
  page._enterTimer = setTimeout(() => {
    page._enterTimer = null;
    fn();
  }, wait);
}

function attach(page, tabIndex) {
  if (!page || tabIndex < 0 || tabIndex >= TAB_PATHS.length) return;
  page._tabIndex = tabIndex;
  page.slideToTab = function (dir, url) {
    go(this, dir, url);
  };
  if (!page.data || !page.data.winW) {
    page.setData({ winW: windowWidth() });
  }
}

module.exports = {
  attach,
  enter: playEnter,
  afterEnter,
  commit,
  reset,
  markDir,
  TAB_PATHS,
};
