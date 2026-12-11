<template>
  <div class="page">
    <header class="nav">
      <div class="nav-actions">
        <button type="button" class="nav-btn" aria-label="返回" @click="back" />
        <i class="nav-split" />
        <button type="button" class="nav-btn home" aria-label="首页" @click="goHome">
          <img src="/images/ui/ico-nav-home.png" alt="" />
        </button>
      </div>
      <strong class="nav-title">{{ item.title || '服务详情' }}</strong>
    </header>
    <div v-if="ready" class="wrap">
      <div v-if="cover" class="hero">
        <img :src="cover" alt="" />
      </div>
      <article class="panel">
        <span v-if="item.groupName" class="group">{{ item.groupName }}</span>
        <h1>{{ item.title }}</h1>
        <p v-if="item.subtitle" class="sub">{{ item.subtitle }}</p>
        <div class="body" v-html="html" />
      </article>
    </div>
    <div v-else class="empty">{{ loading ? '加载中…' : (error || '内容不存在') }}</div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceItem } from '../api';

const route = useRoute();
const router = useRouter();
const loading = ref(true);
const ready = ref(false);
const error = ref('');
const item = ref({});

const cover = computed(() => {
  const u = String(item.value.cover || '');
  if (!u) return '';
  if (/^https?:\/\//i.test(u) || u.startsWith('/images/')) return u;
  return u;
});

const html = computed(() => String(item.value.contentHtml || ''));

function back() {
  if (window.history.length > 1) router.back();
  else router.push('/services');
}

function goHome() {
  router.push('/');
}

onMounted(async () => {
  const id = Number(route.params.id);
  if (!id) {
    loading.value = false;
    error.value = '参数无效';
    return;
  }
  try {
    const data = await getServiceItem(id);
    if (!data || data.type !== 'article') {
      error.value = '这不是文章内容';
      return;
    }
    item.value = data;
    ready.value = true;
    document.title = data.title || '文章';
  } catch (err) {
    error.value = err?.message || '加载失败';
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: #f7f8fa;
  padding-bottom: calc(48 * var(--r));
}
.nav {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: calc(88 * var(--r));
  padding: calc(16 * var(--r)) calc(20 * var(--r));
  background: #fff;
  border-bottom: 1px solid #eef2f7;
}
.nav-actions {
  display: inline-flex;
  align-items: center;
  height: calc(64 * var(--r));
  border-radius: 999px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: #fff;
  overflow: hidden;
  flex-shrink: 0;
}
.nav-btn {
  width: calc(72 * var(--r));
  height: 100%;
  border: 0;
  background: transparent;
  position: relative;
  color: #111827;
  font-size: calc(24 * var(--r));
  font-weight: 700;
  padding: 0;
}
.nav-btn:not(.home)::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 8px;
  height: 8px;
  margin: -5px 0 0 -2px;
  border-left: 2px solid #111827;
  border-bottom: 2px solid #111827;
  transform: rotate(45deg);
}
.nav-btn.home img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  display: block;
  margin: 0 auto;
}
.nav-split {
  width: 1px;
  height: 14px;
  background: rgba(0, 0, 0, 0.12);
  font-style: normal;
}
.nav-title {
  flex: 1;
  min-width: 0;
  font-size: calc(30 * var(--r));
  color: #111827;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hero {
  height: calc(320 * var(--r));
  background: #dbeafe;
}
.hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
.panel {
  margin: calc(-40 * var(--r)) calc(24 * var(--r)) 0;
  position: relative;
  z-index: 1;
  padding: calc(32 * var(--r)) calc(28 * var(--r)) calc(40 * var(--r));
  border-radius: calc(28 * var(--r));
  background: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
}
.group {
  display: inline-block;
  height: calc(40 * var(--r));
  padding: 0 12px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
  font-size: calc(22 * var(--r));
  line-height: calc(40 * var(--r));
}
h1 {
  margin: calc(16 * var(--r)) 0 0;
  font-size: calc(40 * var(--r));
  color: #111827;
  line-height: 1.35;
}
.sub {
  margin: calc(12 * var(--r)) 0 0;
  color: #667085;
  font-size: calc(26 * var(--r));
  line-height: 1.5;
}
.body {
  margin-top: calc(28 * var(--r));
  color: #344054;
  font-size: calc(28 * var(--r));
  line-height: 1.75;
}
.body :deep(img) {
  display: block;
  max-width: 100%;
  margin: 12px 0;
  border-radius: 12px;
}
.body :deep(h1),
.body :deep(h2),
.body :deep(h3) { margin: 0.8em 0 0.35em; line-height: 1.35; color: #111827; }
.body :deep(p) { margin: 0.45em 0; }
.body :deep(ul),
.body :deep(ol) { margin: 0.45em 0; padding-left: 1.3em; }
.body :deep(a) { color: #2563eb; }
.empty {
  padding: calc(120 * var(--r)) calc(40 * var(--r));
  text-align: center;
  color: #98a2b3;
  font-size: calc(28 * var(--r));
}
</style>
