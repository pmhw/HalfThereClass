<template>
  <div class="page">
    <div class="head">
      <h1>赛事</h1>
    </div>

    <div class="seg-float">
      <div class="seg">
        <button type="button" class="seg-item" :class="{ on: tab === 'plan' }" @click="tab = 'plan'">赛事规划</button>
        <button type="button" class="seg-item" :class="{ on: tab === 'lib' }" @click="tab = 'lib'">赛事合集</button>
      </div>
    </div>

    <template v-if="tab === 'plan'">
      <button type="button" class="banner" @click="comingSoon">
        <div class="banner-copy">
          <div class="banner-title">国际数学·全年赛事路线图</div>
          <div class="banner-sub">规划 · 备赛 · 报名 · 考试 · 升学</div>
          <span class="banner-btn">一键规划 →</span>
        </div>
        <div class="banner-art" />
      </button>

      <div class="grades">
        <button
          v-for="item in grades"
          :key="item"
          type="button"
          class="grade"
          :class="{ on: grade === item }"
          @click="pickGrade(item)"
        >{{ item }}</button>
      </div>

      <section class="card road">
        <div class="road-head">
          <img class="road-ico" :src="`${base}images/events-road-ico.png`" alt="" />
          <h2>全年赛事路线图 · 一图看懂</h2>
        </div>
        <div class="road-halves">
          <span class="road-half left">上半年 · 基础与广度</span>
          <span class="road-half right">下半年 · 提升与冲刺</span>
        </div>
        <img class="road-map" :src="`${base}images/events-roadmap.png`" alt="全年赛事路线图" />
      </section>

      <div class="section-head">
        <h2>全年赛事日历</h2>
        <div class="mode">
          <button type="button" :class="{ on: viewMode === 'timeline' }" @click="viewMode = 'timeline'">时间轴</button>
          <button type="button" :class="{ on: viewMode === 'list' }" @click="viewMode = 'list'">列表</button>
        </div>
      </div>

      <div class="months">
        <button
          v-for="item in months"
          :key="item"
          type="button"
          class="month"
          :class="{ on: month === item }"
          @click="pickMonth(item)"
        >{{ item }}月</button>
      </div>

      <div v-if="loading" class="empty">加载中…</div>
      <div v-else-if="!moments.length" class="empty">本月暂无赛事时刻</div>
      <button
        v-for="item in moments"
        :key="item.id"
        type="button"
        class="card moment"
        @click="openMoment(item)"
      >
        <div class="m-badge">{{ item.badge }}</div>
        <div class="m-body">
          <div class="m-title">{{ item.title }}</div>
          <div class="m-tags">
            <span v-if="item.grades" class="chip">{{ item.grades }}</span>
            <span class="chip status" :class="item.status">{{ item.statusLabel }}</span>
          </div>
        </div>
        <div class="m-date">{{ item.dateLabel }}</div>
      </button>
      <button type="button" class="more" @click="comingSoon">查看全年完整赛事日历 ›</button>
    </template>

    <template v-else>
      <div class="lib-hero">
        <div>
          <h2>赛事合集</h2>
          <p>数学 · 科学 · 计算机 · AI</p>
        </div>
        <img class="lib-art" :src="`${base}images/events/lib-hero.png`" alt="" />
      </div>
      <div class="cats">
        <button
          v-for="item in cats"
          :key="item.id"
          type="button"
          class="cat"
          :class="{ on: cat === item.id }"
          @click="pickCat(item.id)"
        >
          <span class="cat-ico"><img :src="item.icon" alt="" /></span>
          <em>{{ item.name }}</em>
        </button>
      </div>
      <p v-if="libLoading" class="empty">加载中…</p>
      <p v-else-if="!filteredLib.length" class="empty">暂无赛事合集</p>
      <button
        v-for="item in filteredLib"
        :key="item.slug"
        type="button"
        class="card lib-card"
        @click="openContest(item.slug)"
      >
        <span class="lib-badge"><img :src="item.icon" alt="" /></span>
        <span class="lib-main">
          <strong>{{ item.title }}</strong>
          <span class="lib-tags">
            <i v-if="item.grades">{{ item.grades }}</i>
            <i class="blue">{{ item.categoryLabel }}</i>
            <i v-for="tag in item.tags" :key="tag" class="purple">{{ tag }}</i>
            <i v-if="item.ended" class="closed">已结束</i>
          </span>
          <em>{{ item.summary || item.tagline }}</em>
        </span>
        <span class="chev">›</span>
      </button>
      <button type="button" class="cta" @click="comingSoon">
        <strong>定制我的赛事路线</strong>
        <span>根据年级与目标，生成专属全年规划</span>
      </button>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getEventContests, getEventMoments } from '../api';

const router = useRouter();
const base = import.meta.env.BASE_URL;
const GRADES = ['全部', 'G3-5', 'G6-8', 'G9-10', 'G11-12'];
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const CAT_ICON = {
  all: `${base}images/events/cat-all.png`,
  math: `${base}images/events/cat-math.png`,
  science: `${base}images/events/cat-science.png`,
  cs: `${base}images/events/cat-cs.png`,
  ai: `${base}images/events/cat-ai.png`,
  other: `${base}images/events/cat-all.png`,
};
const CATS = [
  { id: 'all', name: '全部', icon: CAT_ICON.all },
  { id: 'math', name: '数学', icon: CAT_ICON.math },
  { id: 'science', name: '科学', icon: CAT_ICON.science },
  { id: 'cs', name: '计算机', icon: CAT_ICON.cs },
  { id: 'ai', name: '综合/AI', icon: CAT_ICON.ai },
];

const tab = ref('plan');
const grades = GRADES;
const grade = ref('全部');
const months = MONTHS;
const month = ref(new Date().getMonth() + 1);
const viewMode = ref('timeline');
const moments = ref([]);
const loading = ref(true);
const cats = CATS;
const cat = ref('all');
const library = ref([]);
const libLoading = ref(false);
const filteredLib = computed(() => (
  cat.value === 'all' ? library.value : library.value.filter((item) => item.category === cat.value)
));

async function loadMoments() {
  loading.value = true;
  try {
    const data = await getEventMoments({
      month: month.value,
      grade: grade.value === '全部' ? '' : grade.value,
    });
    moments.value = data?.list || [];
  } catch {
    moments.value = [];
  } finally {
    loading.value = false;
  }
}

async function loadLibrary() {
  libLoading.value = true;
  try {
    const data = await getEventContests();
    library.value = (data?.list || []).map((item) => ({
      ...item,
      icon: CAT_ICON[item.category] || CAT_ICON.other,
    }));
  } catch {
    library.value = [];
  } finally {
    libLoading.value = false;
  }
}

function pickGrade(item) {
  grade.value = item;
  loadMoments();
}

function pickMonth(item) {
  month.value = item;
  loadMoments();
}

function pickCat(id) {
  cat.value = id;
}

function openContest(slug) {
  if (!slug) {
    window.alert('暂无详情');
    return;
  }
  router.push(`/event/${encodeURIComponent(slug)}`);
}

function openMoment(item) {
  if (item?.contestSlug) openContest(item.contestSlug);
  else window.alert('暂无详情');
}

function comingSoon() {
  window.alert('即将开放');
}

onMounted(() => {
  loadMoments();
  loadLibrary();
});
</script>

<style scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: calc(24 * var(--r)) calc(28 * var(--r)) calc(300 * var(--r));
  background: linear-gradient(180deg, #e8eefc 0%, #f5f7fb 120px, #f7f8fa 100%);
}
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.head h1 { margin: 0; font-size: calc(44 * var(--r)); font-weight: 750; color: #1e3a8a; }
.seg-float {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(148 * var(--r) + env(safe-area-inset-bottom));
  z-index: 9990;
  display: flex;
  justify-content: center;
  pointer-events: none;
  padding: 0 24px;
}
.seg {
  pointer-events: auto;
  display: flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255,255,255,.88);
  border: 1px solid rgba(255,255,255,.72);
  box-shadow: 0 8px 20px rgba(15,23,42,.12);
  backdrop-filter: blur(16px) saturate(160%);
  -webkit-backdrop-filter: blur(16px) saturate(160%);
}
.seg-item {
  min-width: 88px; height: 32px; padding: 0 14px; border: 0; border-radius: 999px; white-space: nowrap;
  background: transparent; color: #667085; font-size: calc(26 * var(--r)); font-weight: 650;
}
.seg-item.on { background: #2563eb; color: #fff; box-shadow: 0 4px 10px rgba(37,99,235,.28); }
.banner {
  position: relative; width: 100%; margin-top: 14px; padding: 18px 16px 22px; border: 0; border-radius: 18px;
  text-align: left; color: #fff; overflow: hidden;
  background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 45%, #60a5fa 100%);
  box-shadow: 0 10px 24px rgba(37, 99, 235, .28);
}
.banner-title { font-size: calc(36 * var(--r)); font-weight: 750; max-width: 70%; line-height: 1.3; }
.banner-sub { margin-top: 8px; opacity: .88; font-size: calc(22 * var(--r)); }
.banner-btn {
  display: inline-flex; margin-top: 12px; height: 28px; padding: 0 12px; align-items: center;
  border-radius: 999px; background: rgba(255,255,255,.22); font-size: calc(24 * var(--r)); font-weight: 650;
}
.banner-art {
  position: absolute; right: -8px; top: -8px; width: 96px; height: 96px; border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(255,255,255,.35), transparent 68%);
}
.grades, .months { display: flex; gap: 8px; margin-top: 14px; overflow-x: auto; }
.grade, .month {
  flex-shrink: 0; height: 30px; padding: 0 14px; border: 0; border-radius: 999px;
  background: #fff; color: #667085; font-size: calc(24 * var(--r)); font-weight: 600;
}
.grade.on, .month.on { background: #2563eb; color: #fff; }
.card {
  margin-top: 12px; background: #fff; border-radius: 16px;
  box-shadow: 0 6px 16px rgba(15, 23, 42, .05);
}
.road {
  padding: 16px 14px 12px;
  background:
    radial-gradient(circle at 12% 88%, rgba(147, 197, 253, 0.22), transparent 40%),
    radial-gradient(circle at 88% 18%, rgba(253, 186, 116, 0.16), transparent 36%),
    #fff;
}
.road-head { display: flex; align-items: center; gap: 8px; }
.road-ico { width: 20px; height: 20px; flex-shrink: 0; }
.road h2, .section-head h2, .lib-hero h2 { margin: 0; font-size: calc(30 * var(--r)); color: #111827; }
.road-halves { margin-top: 12px; display: flex; justify-content: space-between; gap: 8px; }
.road-half {
  padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 650;
}
.road-half.left { background: #e8f0ff; color: #2563eb; }
.road-half.right { background: #fff1e7; color: #ea580c; }
.road-map { display: block; width: 100%; margin-top: 6px; }
.section-head { margin-top: 18px; display: flex; align-items: center; justify-content: space-between; }
.mode { display: flex; padding: 2px; border-radius: 999px; background: #eef2ff; }
.mode button {
  height: 26px; padding: 0 10px; border: 0; border-radius: 999px; background: transparent;
  color: #667085; font-size: 12px; font-weight: 600;
}
.mode button.on { background: #fff; color: #2563eb; }
.moment { display: flex; align-items: center; gap: 12px; padding: 12px; }
.m-badge {
  width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; flex-shrink: 0;
  background: linear-gradient(160deg, #dbeafe, #93c5fd); color: #1d4ed8; font-size: 11px; font-weight: 800;
}
.m-body { flex: 1; min-width: 0; text-align: left; }
.m-title { font-size: calc(30 * var(--r)); font-weight: 700; color: #111827; }
.m-tags { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px; }
.chip {
  height: 20px; line-height: 20px; padding: 0 8px; border-radius: 999px;
  background: #eff4ff; color: #2563eb; font-size: 11px; font-weight: 600;
}
.chip.status.open { background: #ecfdf3; color: #067647; }
.chip.status.planned { background: #fffaeb; color: #b54708; }
.chip.status.closed { background: #f2f4f7; color: #667085; }
.m-date { color: #667085; font-size: 12px; font-weight: 600; }
.more, .empty { width: 100%; margin-top: 12px; border: 0; background: transparent; color: #2563eb; font-size: 13px; font-weight: 600; }
.empty { color: #98a2b3; padding: 24px; background: #fff; border-radius: 16px; }
.lib-hero {
  position: relative; margin-top: 14px; padding: 20px 16px; border-radius: 18px; color: #fff; overflow: hidden;
  background: linear-gradient(135deg, #1e40af, #3b82f6 55%, #93c5fd);
}
.lib-hero p { margin: 8px 0 0; opacity: .86; font-size: 12px; }
.lib-art {
  position: absolute; right: 12px; top: 14px; width: 64px; height: 64px;
  filter: drop-shadow(0 6px 12px rgba(15,23,42,.18));
}
.cats { margin-top: 14px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.cat { border: 0; background: transparent; color: #667085; font-size: 11px; }
.cat-ico {
  width: 46px; height: 46px; margin: 0 auto 6px; border-radius: 14px; display: grid; place-items: center;
  background: #fff; box-shadow: 0 4px 10px rgba(15,23,42,.05); border: 1px solid transparent; box-sizing: border-box;
}
.cat-ico img { width: 30px; height: 30px; display: block; }
.cat.on { color: #1d4ed8; font-weight: 700; }
.cat.on .cat-ico { border-color: #2563eb; background: #eff6ff; }
.lib-card {
  width: 100%; display: flex; align-items: center; gap: 12px; padding: 14px 12px; border: 0; text-align: left;
}
.lib-badge {
  width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; flex-shrink: 0;
  background: #fff7ed;
}
.lib-badge img { width: 30px; height: 30px; display: block; }
.lib-main { flex: 1; min-width: 0; display: grid; gap: 6px; }
.lib-main strong { color: #111827; font-size: calc(30 * var(--r)); }
.lib-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.lib-tags i {
  font-style: normal; height: 20px; line-height: 20px; padding: 0 8px; border-radius: 999px;
  background: #eff4ff; color: #2563eb; font-size: 11px; font-weight: 600;
}
.lib-tags i.purple { background: #f5f3ff; color: #7c3aed; }
.lib-tags i.closed { background: #f2f4f7; color: #667085; }
.moment { width: 100%; border: 0; background: #fff; }
.lib-main em { font-style: normal; color: #98a2b3; font-size: 12px; line-height: 1.4; }
.chev { color: #d0d5dd; font-size: 20px; }
.cta {
  width: 100%; margin-top: 16px; padding: 16px 14px; border: 0; border-radius: 16px; color: #fff;
  background: linear-gradient(135deg, #1d4ed8, #3b82f6); box-shadow: 0 10px 20px rgba(37,99,235,.28);
}
.cta strong { display: block; font-size: calc(32 * var(--r)); }
.cta span { display: block; margin-top: 6px; opacity: .88; font-size: 12px; }
</style>
