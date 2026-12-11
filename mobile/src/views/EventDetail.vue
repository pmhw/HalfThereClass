<template>
  <div class="page" v-if="detail">
    <header class="top">
      <button type="button" class="back" @click="router.back()">‹</button>
      <h1>竞赛详情</h1>
    </header>

    <section class="hero">
      <div class="hero-copy">
        <h2>{{ detail.title }}</h2>
        <p v-if="detail.titleEn" class="en">{{ detail.titleEn }}</p>
        <span v-if="detail.tagline" class="tag">{{ detail.tagline }}</span>
        <span v-if="detail.ended" class="ended">已结束</span>
      </div>
      <div class="art" aria-hidden="true" />
    </section>

    <section class="stats">
      <div class="stat"><em>适合年级</em><strong>{{ detail.grades || '—' }}</strong></div>
      <div class="stat"><em>考试时长</em><strong>{{ detail.duration || '—' }}</strong></div>
      <div class="stat"><em>题目数量</em><strong>{{ detail.questionCount || '—' }}</strong></div>
      <div class="stat"><em>题型</em><strong>{{ detail.questionType || '—' }}</strong></div>
    </section>

    <nav class="tabs">
      <button
        v-for="item in detail.tabs || []"
        :key="item.id"
        type="button"
        :class="{ on: tab === item.id }"
        @click="tab = item.id"
      >{{ item.label }}</button>
    </nav>

    <section v-if="tab === 'intro'" class="body">
      <article v-if="detail.intro" class="sec">
        <h3>赛事简介</h3>
        <p>{{ detail.intro }}</p>
      </article>
      <article v-if="detail.audience" class="sec">
        <h3>参赛对象</h3>
        <p>{{ detail.audience }}</p>
      </article>
      <article v-if="detail.examContent" class="sec">
        <h3>考试内容</h3>
        <p>{{ detail.examContent }}</p>
      </article>
      <article v-if="detail.milestones?.length" class="sec">
        <h3>重要时间节点</h3>
        <div class="timeline">
          <div v-for="(item, i) in detail.milestones" :key="i" class="tl" :class="{ on: item.active }">
            <b>{{ item.label }}</b>
            <span>{{ item.date }}</span>
          </div>
        </div>
      </article>
      <article v-if="detail.awards?.length" class="sec">
        <h3>奖项设置</h3>
        <p v-for="(item, i) in detail.awards" :key="i" class="award">
          <strong>{{ item.name }}</strong><template v-if="item.desc">：{{ item.desc }}</template>
        </p>
      </article>
    </section>

    <section v-else-if="tab === 'schedule'" class="body md" v-html="detail.scheduleHtml || '<p class=empty>暂无考试安排</p>'" />
    <section v-else-if="tab === 'awards'" class="body">
      <p v-for="(item, i) in detail.awards || []" :key="i" class="award card">
        <strong>{{ item.name }}</strong>
        <span v-if="item.desc">{{ item.desc }}</span>
      </p>
      <p v-if="!(detail.awards || []).length" class="empty">暂无奖项说明</p>
    </section>
    <section v-else-if="tab === 'advice'" class="body md" v-html="detail.adviceHtml || '<p class=empty>暂无备考建议</p>'" />
    <section v-else class="body">
      <article v-for="(item, i) in detail.faq || []" :key="i" class="faq">
        <h4>Q. {{ item.q }}</h4>
        <p>{{ item.a }}</p>
      </article>
      <p v-if="!(detail.faq || []).length" class="empty">暂无常见问题</p>
    </section>

    <footer class="footer">
      <button type="button" class="fav" :class="{ on: fav }" @click="toggleFav">收藏</button>
      <button
        type="button"
        class="cta"
        :disabled="detail.ctaDisabled"
        @click="onRegister"
      >{{ detail.ctaLabel }}</button>
    </footer>
  </div>
  <div v-else class="page state">
    <p>{{ loading ? '加载中…' : (error || '竞赛不存在') }}</p>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getEventContest } from '../api';

const route = useRoute();
const router = useRouter();
const loading = ref(true);
const error = ref('');
const detail = ref(null);
const tab = ref('intro');
const fav = ref(false);

function favKey(slug) {
  return `event_fav_${slug || ''}`;
}

async function boot() {
  loading.value = true;
  error.value = '';
  try {
    const slug = String(route.params.slug || '');
    const data = await getEventContest(slug);
    detail.value = data;
    fav.value = localStorage.getItem(favKey(data.slug)) === '1';
    tab.value = 'intro';
  } catch (err) {
    error.value = err?.message || '加载失败';
  } finally {
    loading.value = false;
  }
}

function toggleFav() {
  if (!detail.value) return;
  fav.value = !fav.value;
  if (fav.value) localStorage.setItem(favKey(detail.value.slug), '1');
  else localStorage.removeItem(favKey(detail.value.slug));
}

function onRegister() {
  if (!detail.value || detail.value.ctaDisabled) return;
  const url = String(detail.value.registerUrl || '').trim();
  if (/^https?:\/\//i.test(url)) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  window.alert('请联系顾问报名');
}

onMounted(boot);
</script>

<style scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 12px 16px 96px;
  background: linear-gradient(180deg, #d9e7ff 0%, #eef3fb 140px, #f7f8fa 100%);
}
.page.state { display: grid; place-items: center; color: #98a2b3; }
.top { display: flex; align-items: center; gap: 8px; }
.top h1 { margin: 0; font-size: 17px; color: #111827; }
.back {
  width: 32px; height: 32px; border: 0; border-radius: 10px; background: #fff;
  color: #344054; font-size: 22px; line-height: 1;
}
.hero {
  position: relative; margin-top: 12px; padding: 18px 16px; border-radius: 18px; overflow: hidden;
  background: linear-gradient(135deg, #6ba5ff, #3b74ef); color: #fff;
  box-shadow: 0 12px 24px rgba(59, 116, 239, .28);
}
.hero h2 { margin: 0; font-size: 22px; max-width: 70%; line-height: 1.3; }
.en { margin: 8px 0 0; opacity: .86; font-size: 12px; }
.tag, .ended {
  display: inline-flex; margin-top: 12px; margin-right: 8px; padding: 6px 10px; border-radius: 999px;
  background: rgba(255,255,255,.95); color: #2563eb; font-size: 12px; font-weight: 650;
}
.ended { background: rgba(15,23,42,.28); color: #fff; }
.art {
  position: absolute; right: -10px; top: -10px; width: 110px; height: 110px; border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(255,255,255,.35), transparent 70%);
}
.stats {
  margin-top: 12px; display: grid; grid-template-columns: repeat(4, 1fr); background: #fff;
  border-radius: 16px; box-shadow: 0 6px 16px rgba(15,23,42,.05);
}
.stat {
  padding: 12px 4px; text-align: center; position: relative;
}
.stat + .stat::before {
  content: ''; position: absolute; left: 0; top: 14px; bottom: 14px; width: 1px; background: #eef2f6;
}
.stat em { display: block; color: #98a2b3; font-style: normal; font-size: 11px; }
.stat strong { display: block; margin-top: 6px; color: #111827; font-size: 13px; }
.tabs {
  margin-top: 12px; display: flex; gap: 14px; overflow-x: auto;
}
.tabs button {
  flex-shrink: 0; height: 36px; border: 0; background: transparent; color: #667085; font-size: 14px; position: relative;
}
.tabs button.on { color: #2563eb; font-weight: 740; }
.tabs button.on::after {
  content: ''; position: absolute; left: 18%; right: 18%; bottom: 2px; height: 3px; border-radius: 999px; background: #2563eb;
}
.body { margin-top: 8px; }
.sec { margin-top: 16px; }
.sec h3 { margin: 0 0 8px; font-size: 16px; color: #111827; }
.sec p, .award, .faq p { margin: 0; color: #4b5563; font-size: 14px; line-height: 1.7; }
.timeline { display: grid; grid-template-columns: repeat(4, minmax(70px, 1fr)); gap: 8px; }
.tl { text-align: center; }
.tl b { display: block; color: #667085; font-size: 12px; }
.tl span { display: block; margin-top: 4px; color: #98a2b3; font-size: 11px; }
.tl.on b, .tl.on span { color: #2563eb; }
.award.card, .faq {
  margin-top: 10px; padding: 12px; border-radius: 12px; background: #fff;
  box-shadow: 0 4px 12px rgba(15,23,42,.04);
}
.award.card span { display: block; margin-top: 4px; color: #667085; }
.faq h4 { margin: 0; font-size: 14px; color: #111827; }
.md {
  padding: 14px; border-radius: 14px; background: #fff; color: #344054; font-size: 14px; line-height: 1.7;
  box-shadow: 0 4px 12px rgba(15,23,42,.04);
}
.empty { color: #98a2b3; text-align: center; padding: 24px 0; }
.footer {
  position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 10px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: rgba(255,255,255,.96); border-top: 1px solid #eef2f6;
}
.fav {
  width: 64px; height: 46px; border: 0; border-radius: 12px; background: #f8fafc; color: #667085; font-size: 12px;
}
.fav.on { background: #eff6ff; color: #2563eb; }
.cta {
  flex: 1; height: 46px; border: 0; border-radius: 999px;
  background: linear-gradient(90deg, #3b82f6, #2563eb); color: #fff; font-size: 15px; font-weight: 740;
}
.cta:disabled { background: #cbd5e1; }
</style>
