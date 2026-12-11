<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1>赛事时刻</h1>
        <p>
          配置小程序「赛事 · 赛事规划」时间轴。详情正文请到
          <RouterLink to="/event-contests">赛事内容页</RouterLink>
          配置。
        </p>
      </div>
      <div class="actions">
        <RouterLink class="btn" to="/event-contests">去配置内容页</RouterLink>
        <button class="btn primary" type="button" @click="openForm()">新增时刻</button>
      </div>
    </div>

    <PageLoad :loading="loading" :ready="ready" :error="error" :columns="5" @retry="boot">
      <div class="card">
        <table v-if="list.length">
          <thead>
            <tr>
              <th>比赛</th>
              <th>日期</th>
              <th>年级</th>
              <th>分类</th>
              <th>状态</th>
              <th>显示</th>
              <th style="width:120px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in list" :key="item.id">
              <td>
                <b>{{ item.title }}</b>
                <div class="muted">{{ item.badge }}{{ item.subtitle ? ` · ${item.subtitle}` : '' }}</div>
              </td>
              <td>{{ item.dateLabel || item.date }}</td>
              <td>{{ item.grades || '—' }}</td>
              <td>{{ item.categoryLabel }}</td>
              <td>
                <span class="tag" :class="item.status">{{ item.statusLabel }}</span>
              </td>
              <td>
                <span class="tag" :class="item.enabled ? 'ok' : 'off'">{{ item.enabled ? '显示' : '隐藏' }}</span>
              </td>
              <td>
                <ActionBtn icon="pencil" tip="编辑" @click="openForm(item)" />
                <ActionBtn icon="trash" tip="删除" tone="danger" @click="askRemove(item)" />
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty">还没有赛事时刻，点右上角新增一条</p>
      </div>
    </PageLoad>

    <PageModal :open="!!form" size="narrow" :title="form?.id ? '编辑赛事时刻' : '新增赛事时刻'" icon="cal" @close="form = null">
      <form v-if="form" class="form" @submit.prevent="save">
        <label class="field">
          <span>比赛名称</span>
          <input v-model="form.title" maxlength="40" placeholder="例如：AMC8 数学竞赛" required />
        </label>
        <label class="field">
          <span>左侧缩写</span>
          <input v-model="form.badge" maxlength="12" placeholder="例如：AMC8" />
        </label>
        <label class="field">
          <span>日期</span>
          <input v-model="form.date" type="date" required />
        </label>
        <label class="field">
          <span>年级标签</span>
          <input v-model="form.grades" maxlength="20" placeholder="例如：G6-8" />
        </label>
        <label class="field">
          <span>分类</span>
          <select v-model="form.category">
            <option v-for="opt in categoryOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>状态</span>
          <select v-model="form.status">
            <option v-for="opt in statusOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>简介（可选）</span>
          <input v-model="form.subtitle" maxlength="60" placeholder="一句话说明" />
        </label>
        <label class="field">
          <span>关联竞赛详情</span>
          <select v-model="form.contestSlug">
            <option value="">不跳转详情</option>
            <option v-for="opt in contestOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>排序</span>
          <input v-model.number="form.sort" type="number" />
        </label>
        <label class="check">
          <input v-model="form.enabled" type="checkbox" />
          <span>在小程序显示</span>
        </label>
        <div class="modal-actions">
          <button class="btn" type="button" @click="form = null">取消</button>
          <button class="btn primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
        </div>
      </form>
    </PageModal>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import ActionBtn from '../components/ActionBtn.vue';
import PageLoad from '../components/PageLoad.vue';
import PageModal from '../components/PageModal.vue';
import { api } from '../api';
import { usePageLoad } from '../composables/usePageLoad';
import { notify } from '../notify';

const { loading, ready, error, run } = usePageLoad();
const list = ref([]);
const statusOptions = ref([]);
const categoryOptions = ref([]);
const contestOptions = ref([]);
const form = ref(null);
const saving = ref(false);

async function boot() {
  await run(async () => {
    const data = await api.eventMoments();
    list.value = data.list || [];
    statusOptions.value = data.statusOptions || [];
    categoryOptions.value = data.categoryOptions || [];
    contestOptions.value = data.contestOptions || [];
  });
}

function openForm(item) {
  form.value = item
    ? {
        id: item.id,
        title: item.title,
        badge: item.badge || '',
        date: item.date,
        grades: item.grades || '',
        category: item.category || 'math',
        status: item.status || 'planned',
        subtitle: item.subtitle || '',
        contestSlug: item.contestSlug || '',
        sort: item.sort || 0,
        enabled: item.enabled !== false,
      }
    : {
        title: '',
        badge: '',
        date: '',
        grades: '',
        category: 'math',
        status: 'planned',
        subtitle: '',
        contestSlug: '',
        sort: list.value.length * 10,
        enabled: true,
      };
}

async function save() {
  if (!form.value || saving.value) return;
  saving.value = true;
  try {
    await api.saveEventMoment(form.value);
    form.value = null;
    await boot();
  } catch (err) {
    notify.error(err.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function askRemove(item) {
  if (!(await notify.confirm({ title: '删除赛事时刻', message: `确定删除「${item.title}」？`, danger: true }))) return;
  await api.deleteEventMoment(item.id);
  await boot();
}

onMounted(boot);
</script>

<style scoped>
.card { padding: 0; overflow: hidden; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 14px 16px; text-align: left; border-bottom: 1px solid #eef2f6; vertical-align: top; }
th { color: #667085; font-size: 13px; font-weight: 600; background: #f8fafc; }
.muted { margin-top: 4px; color: #98a2b3; font-size: 12px; }
.empty { padding: 48px; text-align: center; color: #98a2b3; }
.tag {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.tag.open { color: #067647; background: #ecfdf3; }
.tag.planned { color: #b54708; background: #fffaeb; }
.tag.closed { color: #667085; background: #f2f4f7; }
.tag.ok { color: #067647; background: #ecfdf3; }
.tag.off { color: #667085; background: #f2f4f7; }
.form { display: grid; gap: 14px; }
.field { display: grid; gap: 6px; }
.field span { color: #667085; font-size: 13px; }
.field input, .field select {
  height: 40px;
  padding: 0 12px;
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  background: #fff;
}
.check { display: flex; align-items: center; gap: 8px; color: #344054; }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
</style>
