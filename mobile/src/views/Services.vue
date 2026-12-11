<template>
  <div class="page">
    <header class="head">
      <div class="head-text">
        <h1>服务</h1>
        <p>夏校冬校 · 资料报名与分享</p>
      </div>
      <label class="search">
        <img class="search-ico" src="/images/ui/ico-search.png" alt="" />
        <input v-model.trim="keyword" type="search" placeholder="搜索标题…" />
      </label>
    </header>

    <div v-if="groups.length" class="layout">
      <aside class="side">
        <button
          v-for="item in groups"
          :key="item.id"
          type="button"
          class="side-item"
          :class="{ on: activeId === item.id }"
          @click="activeId = item.id"
        >
          <img class="side-ico" :src="item.icon" alt="" />
          <span>{{ item.name }}</span>
        </button>
      </aside>
      <section class="main">
        <div class="main-head">
          <strong>{{ active?.name || '服务' }}</strong>
          <em>{{ filtered.length }} 条</em>
        </div>
        <button
          v-for="item in filtered"
          :key="item.id"
          type="button"
          class="card"
          @click="open(item)"
        >
          <img v-if="item.cover" class="thumb" :src="item.cover" alt="" />
          <span v-else class="thumb placeholder">{{ item.type === 'article' ? '文' : '链' }}</span>
          <span class="body">
            <b>{{ item.title }}</b>
            <span class="tags">
              <i>{{ active?.name }}</i>
              <i class="type">{{ item.type === 'article' ? '文章' : '外链' }}</i>
            </span>
            <em v-if="item.subtitle">{{ item.subtitle }}</em>
          </span>
        </button>
        <p v-if="!filtered.length" class="empty">{{ keyword ? '没有匹配内容' : '这里还没有内容' }}</p>
      </section>
    </div>
    <div v-else class="empty-page">
      <strong>{{ loading ? '加载中…' : '服务筹备中' }}</strong>
      <p v-if="!loading">夏校、冬校等入口会显示在这里</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { getServiceNav } from '../api';

const GROUP_ICONS = [
  '/images/ui/ico-edu.png',
  '/images/ui/ico-book.png',
  '/images/ui/ico-award.png',
  '/images/ui/ico-course.png',
  '/images/ui/ico-list.png',
  '/images/ui/ico-file.png',
];

const CAMP = {
  title: 'AI科研与跨学科创新实践营',
  type: 'link',
  url: '/m/camp',
  subtitle: '3 天 · 6 小时 · 点击查看完整方案',
  cover: '/images/camp-cover.jpg',
};

function defaultGroups() {
  return [
    { id: -1, name: '夏校冬校', icon: GROUP_ICONS[0], links: [{ ...CAMP, id: -101, groupId: -1 }] },
  ];
}

function resolveCover(item) {
  const cover = String(item?.cover || '').trim();
  if (cover) return cover;
  if (item?.title === CAMP.title || item?.url === CAMP.url) return CAMP.cover;
  return '';
}

function decorate(list) {
  return (list || []).map((g, i) => ({
    ...g,
    icon: GROUP_ICONS[i % GROUP_ICONS.length],
    links: (g.links || []).map((item) => ({
      ...item,
      cover: resolveCover(item),
      type: item.type === 'article' ? 'article' : 'link',
    })),
  }));
}

const router = useRouter();
const loading = ref(true);
const groups = ref([]);
const activeId = ref(null);
const keyword = ref('');

const active = computed(() => groups.value.find((item) => item.id === activeId.value) || null);
const filtered = computed(() => {
  const links = active.value?.links || [];
  const kw = keyword.value.toLowerCase();
  if (!kw) return links;
  return links.filter((item) => `${item.title || ''} ${item.subtitle || ''}`.toLowerCase().includes(kw));
});

async function load() {
  loading.value = true;
  try {
    const data = await getServiceNav();
    const next = decorate(data.groups || []);
    groups.value = next.length ? next : decorate(defaultGroups());
    activeId.value = groups.value[0]?.id || null;
  } catch {
    groups.value = decorate(defaultGroups());
    activeId.value = groups.value[0]?.id || null;
  } finally {
    loading.value = false;
  }
}

function open(item) {
  if (!item) return;
  if (item.type === 'article') {
    router.push(`/service-article/${item.id}`);
    return;
  }
  const url = String(item.url || '').trim();
  if (!url) return;
  if (url.startsWith('/')) {
    router.push(url.replace(/^\/m/, '') || '/');
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

watch(activeId, () => {
  keyword.value = '';
});

onMounted(load);
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: linear-gradient(180deg, #e8f0fc 0%, #f4f7fb 120px, #f7f8fa 100%);
  padding-bottom: calc(160 * var(--r));
}
.head {
  display: flex;
  align-items: center;
  gap: calc(16 * var(--r));
  padding: calc(24 * var(--r)) calc(28 * var(--r)) calc(20 * var(--r));
}
.head-text { flex: 1; min-width: 0; }
.head h1 {
  margin: 0;
  font-size: calc(48 * var(--r));
  font-weight: 700;
  color: #1e3a8a;
  line-height: 1.15;
}
.head p {
  margin: calc(6 * var(--r)) 0 0;
  color: #94a3b8;
  font-size: calc(22 * var(--r));
}
.search {
  flex: 1.1;
  max-width: 180px;
  height: calc(68 * var(--r));
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.06);
}
.search-ico {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  opacity: 0.55;
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  outline: none;
  font-size: calc(24 * var(--r));
}

.layout {
  display: flex;
  min-height: calc(100vh - 220 * var(--r));
  margin: 0 calc(20 * var(--r));
  border-radius: calc(28 * var(--r)) calc(28 * var(--r)) 0 0;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
}
.side {
  width: calc(168 * var(--r));
  flex-shrink: 0;
  background: #f3f6fb;
}
.side-item {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: calc(28 * var(--r)) calc(10 * var(--r));
  border: 0;
  background: transparent;
  color: #667085;
  font-size: calc(24 * var(--r));
  font-weight: 600;
  position: relative;
}
.side-item.on {
  background: #fff;
  color: #16a34a;
}
.side-item.on::before {
  content: '';
  position: absolute;
  left: 0;
  top: 24%;
  bottom: 24%;
  width: 3px;
  border-radius: 0 4px 4px 0;
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, 0.45);
}
.side-ico {
  width: 20px;
  height: 20px;
  object-fit: contain;
}
.side-item:not(.on) .side-ico { opacity: 0.72; }

.main {
  flex: 1;
  padding: calc(20 * var(--r));
  background: #fff;
}
.main-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: calc(16 * var(--r));
}
.main-head strong { font-size: calc(32 * var(--r)); color: #111827; }
.main-head em { color: #98a2b3; font-style: normal; font-size: calc(22 * var(--r)); }

.card {
  width: 100%;
  display: flex;
  gap: calc(16 * var(--r));
  padding: calc(18 * var(--r));
  margin-bottom: calc(14 * var(--r));
  border: 1px solid #eef2f7;
  border-radius: calc(22 * var(--r));
  background: #f8fafc;
  text-align: left;
}
.thumb {
  width: calc(132 * var(--r));
  height: calc(100 * var(--r));
  border-radius: calc(16 * var(--r));
  object-fit: cover;
  flex-shrink: 0;
  background: #e8eef8;
}
.thumb.placeholder {
  display: grid;
  place-items: center;
  color: #64748b;
  font-size: calc(28 * var(--r));
  font-weight: 700;
  background: linear-gradient(135deg, #dbeafe, #e0e7ff);
}
.body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.body b {
  color: #111827;
  font-size: calc(28 * var(--r));
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
.tags i {
  font-style: normal;
  height: calc(34 * var(--r));
  padding: 0 10px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
  font-size: calc(20 * var(--r));
  line-height: calc(34 * var(--r));
}
.tags i.type { background: #eef2ff; color: #4f46e5; }
.body em {
  color: #98a2b3;
  font-style: normal;
  font-size: calc(22 * var(--r));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.empty, .empty-page {
  padding: calc(80 * var(--r)) calc(32 * var(--r));
  text-align: center;
  color: #98a2b3;
}
.empty-page { padding-top: calc(200 * var(--r)); }
.empty-page strong { display: block; color: #111827; font-size: calc(34 * var(--r)); }
</style>
