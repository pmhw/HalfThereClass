<template>
  <div class="page safe-bottom">
    <header class="nav">
      <button type="button" class="back" @click="goBack(router, '/my')">‹ 返回</button>
      <span>累计授课</span>
    </header>

    <div class="summary card">
      <div class="sum-row">
        <div>
          <div class="label">累计授课</div>
          <div class="amount">{{ totalSessions }}<small>节</small></div>
        </div>
        <div>
          <div class="label">课时费</div>
          <div v-if="totalAmount" class="amount money">¥{{ totalAmount }}</div>
          <div v-else class="amount muted">暂未开放</div>
        </div>
      </div>
      <div class="sub">按学期汇总 · 金额以后台结算与机构设置为准</div>
    </div>

    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="!semesters.length" class="empty">还没有授课记录</div>

    <section v-for="item in semesters" :key="item.id ?? 'none'" class="card sem">
      <button type="button" class="sem-head" @click="item.open = !item.open">
        <div class="sem-main">
          <strong>{{ item.name }}</strong>
          <em>{{ item.sessions }} 节 · {{ item.openCount ? `可展示 ${item.openCount} 节` : '课时费未开放' }}</em>
        </div>
        <div class="sem-right">
          <b v-if="item.amountText">¥{{ item.amountText }}</b>
          <b v-else class="muted">—</b>
          <span class="chev" :class="{ up: item.open }">›</span>
        </div>
      </button>
      <div v-if="item.open" class="sem-body">
        <article v-for="row in item.items" :key="row.id" class="row">
          <div>
            <div class="title">{{ row.title }}</div>
            <div class="meta">{{ row.date }}{{ row.startTime ? ` ${row.startTime}` : '' }}{{ row.school ? ` · ${row.school}` : '' }}</div>
          </div>
          <div v-if="row.showFee" class="fee">¥{{ row.teacherFee }}</div>
          <div v-else class="off">未开放</div>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { goBack } from '../utils/helpers';
import { getTeacherTeachingStats } from '../api';

const router = useRouter();
const loading = ref(true);
const totalSessions = ref(0);
const totalAmount = ref('');
const semesters = ref([]);

onMounted(async () => {
  loading.value = true;
  try {
    const data = await getTeacherTeachingStats();
    totalSessions.value = data?.totalSessions || 0;
    totalAmount.value = data?.totalAmount != null ? Number(data.totalAmount).toFixed(2) : '';
    semesters.value = (data?.semesters || []).map((item) => ({
      ...item,
      open: true,
      amountText: item.amount != null ? Number(item.amount).toFixed(2) : '',
    }));
  } catch {
    semesters.value = [];
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.page { min-height: 100vh; padding: calc(24 * var(--r)); background: var(--bg-color); }
.nav { display: flex; align-items: center; gap: calc(16 * var(--r)); margin-bottom: calc(24 * var(--r)); font-weight: 650; }
.back { color: #2563eb; }
.summary { margin-bottom: calc(24 * var(--r)); }
.sum-row { display: flex; gap: 16px; }
.sum-row > div { flex: 1; }
.label { color: #667085; font-size: calc(24 * var(--r)); }
.amount { font-size: calc(44 * var(--r)); font-weight: 750; color: #111827; margin-top: 6px; }
.amount.money { color: #2563eb; }
.amount.muted { color: #98a2b3; font-size: calc(32 * var(--r)); font-weight: 600; }
.amount small { margin-left: 4px; font-size: calc(24 * var(--r)); color: #667085; font-weight: 600; }
.sub { margin-top: 10px; color: #98a2b3; font-size: calc(22 * var(--r)); }
.sem { margin-bottom: calc(16 * var(--r)); padding: 0; overflow: hidden; }
.sem-head {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 0;
  background: transparent;
  text-align: left;
}
.sem-main { flex: 1; min-width: 0; }
.sem-main strong { display: block; color: #111827; font-size: calc(30 * var(--r)); }
.sem-main em { display: block; margin-top: 4px; color: #98a2b3; font-style: normal; font-size: calc(22 * var(--r)); }
.sem-right { display: flex; align-items: center; gap: 6px; color: #2563eb; font-size: calc(28 * var(--r)); }
.sem-right .muted { color: #98a2b3; font-weight: 500; }
.chev { color: #98a2b3; transform: rotate(90deg); transition: transform .15s ease; }
.chev.up { transform: rotate(-90deg); }
.sem-body { border-top: 1px solid #f1f5f9; padding: 4px 8px 10px; }
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 8px;
}
.title { font-weight: 650; color: #111827; }
.meta { margin-top: 4px; color: #98a2b3; font-size: calc(22 * var(--r)); }
.fee { color: #2563eb; font-weight: 700; }
.off { color: #98a2b3; font-size: calc(24 * var(--r)); }
.empty { text-align: center; color: #98a2b3; padding: calc(60 * var(--r)); }
</style>
