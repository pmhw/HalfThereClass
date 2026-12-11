<template>
  <section>
    <div class="page-head">
      <div>
        <h1>收入记录</h1>
        <p>课时费归教师，机构分佣另计。平台利润 = 校方价格 − 课时费 − 分佣，见「财务管理」。可按学期筛选历史。</p>
      </div>
      <label class="field pick">
        <select v-model="semesterId" @change="load">
          <option value="">全部学期</option>
          <option v-for="item in semesters" :key="item.id" :value="String(item.id)">
            {{ labelOf(item) }}
          </option>
        </select>
      </label>
    </div>
    <PageLoad
      :loading="loading"
      :ready="ready"
      :error="error"
      :columns="8"
      @retry="load"
    >
    <article class="card">
      <table>
        <thead>
          <tr>
            <th>学期</th>
            <th>教师</th>
            <th>课程</th>
            <th>日期</th>
            <th>课时费</th>
            <th>机构分佣</th>
            <th>教师实得</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in list" :key="item.id">
            <td>{{ labelOf(item.semester) }}</td>
            <td>{{ item.user.teacherCert?.realName || item.user.nickname }}</td>
            <td>{{ item.course.title }}</td>
            <td>{{ item.date }}{{ item.startTime ? ` ${item.startTime}` : '' }}</td>
            <td>{{ item.baseFee == null ? '未配置' : `¥${item.baseFee}` }}</td>
            <td>{{ item.commission == null ? '—' : `¥${item.commission}` }}</td>
            <td>{{ item.teacherFee == null ? '—' : `¥${item.teacherFee}` }}</td>
            <td>{{ item.status }}</td>
          </tr>
          <tr v-if="!list.length"><td colspan="8" class="empty">签到并固定月份后才会生成收入记录</td></tr>
        </tbody>
      </table>
    </article>
    </PageLoad>
  </section>
</template>

<script setup>
import { ref } from 'vue';
import { api } from '../api';
import PageLoad from '../components/PageLoad.vue';
import { usePageLoad } from '../composables/usePageLoad';

const list = ref([]);
const semesters = ref([]);
const semesterId = ref('');
const { loading, ready, error, run, bindLoad } = usePageLoad();

function labelOf(item) {
  if (!item) return '—';
  const season = item.season === 'spring' ? '春' : item.season === 'autumn' ? '秋' : '';
  if (item.year && season) return `${String(item.year).slice(-2)}${season}`;
  return item.name || '—';
}

async function load() {
  await run(async () => {
    const [rows, terms] = await Promise.all([
      api.incomes(semesterId.value ? { semesterId: semesterId.value } : {}),
      api.semesters(),
    ]);
    list.value = rows;
    semesters.value = Array.isArray(terms) ? terms : [];
  });
}
bindLoad(load);
</script>

<style scoped>
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.field.pick select {
  height: 36px;
  min-width: 160px;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0 10px;
  background: #fff;
}
</style>
