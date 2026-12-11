<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1>赛事合集 · 内容页</h1>
        <p>
          这里配置小程序「竞赛详情」整页内容：横幅、四栏速览、赛事介绍 / 考试安排 / 奖项 / 备考 / FAQ。
          考试日过后会自动显示「已结束」。
        </p>
      </div>
      <div class="actions">
        <button class="btn" type="button" :disabled="!form" @click="closeEditor">返回列表</button>
        <button class="btn primary" type="button" @click="openForm()">新增竞赛</button>
      </div>
    </div>

    <PageLoad :loading="loading" :ready="ready" :error="error" :columns="5" @retry="boot">
      <!-- 列表 -->
      <div v-if="!form" class="card">
        <table v-if="list.length">
          <thead>
            <tr>
              <th>竞赛</th>
              <th>内容完整度</th>
              <th>考试日</th>
              <th>状态</th>
              <th>显示</th>
              <th style="width:160px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in list" :key="item.id">
              <td>
                <b>{{ item.title }}</b>
                <div class="muted">{{ item.badge }} · {{ item.slug }}</div>
              </td>
              <td>
                <div class="bars">
                  <span class="bar" :class="{ on: !!item.intro }">介绍</span>
                  <span class="bar" :class="{ on: (item.milestones || []).length }">时间轴</span>
                  <span class="bar" :class="{ on: (item.awards || []).length }">奖项</span>
                  <span class="bar" :class="{ on: !!item.scheduleMd }">安排</span>
                  <span class="bar" :class="{ on: !!item.adviceMd }">备考</span>
                  <span class="bar" :class="{ on: (item.faq || []).length }">FAQ</span>
                </div>
              </td>
              <td>{{ item.examDate || '—' }}</td>
              <td>
                <span class="tag" :class="item.ended ? 'closed' : 'open'">{{ item.statusLabel }}</span>
              </td>
              <td>
                <span class="tag" :class="item.enabled ? 'ok' : 'off'">{{ item.enabled ? '显示' : '隐藏' }}</span>
              </td>
              <td>
                <button class="btn tiny primary" type="button" @click="openForm(item)">配置内容页</button>
                <ActionBtn icon="trash" tip="删除" tone="danger" @click="askRemove(item)" />
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty">还没有竞赛，点右上角新增；也可选模板一键生成 AMC8 等内容页</p>
      </div>

      <!-- 整页内容编辑器 -->
      <div v-else class="editor">
        <aside class="side card">
          <div class="side-head">
            <strong>{{ form.id ? '编辑内容页' : '新建内容页' }}</strong>
            <p class="muted">对应小程序竞赛详情</p>
          </div>
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            class="side-item"
            :class="{ on: section === tab.id }"
            @click="section = tab.id"
          >
            <span>{{ tab.label }}</span>
            <em>{{ tab.hint }}</em>
          </button>

          <label v-if="!form.id" class="tpl-box">
            <span>用模板快速填充</span>
            <select v-model="templateSlug" @change="applyTemplate">
              <option value="">选择示例…</option>
              <option v-for="tpl in templates" :key="tpl.slug" :value="tpl.slug">{{ tpl.badge }} · {{ tpl.title }}</option>
            </select>
          </label>

          <div class="side-actions">
            <button class="btn" type="button" @click="closeEditor">取消</button>
            <button class="btn primary" type="button" :disabled="saving" @click="save">
              {{ saving ? '保存中…' : '保存内容页' }}
            </button>
          </div>
        </aside>

        <article class="main card">
          <div class="main-head">
            <div>
              <h2>{{ sectionMeta.label }}</h2>
              <p>{{ sectionMeta.desc }}</p>
            </div>
            <span class="pill">slug: {{ form.slug || '未填' }}</span>
          </div>

          <div v-show="section === 'basic'" class="pane">
            <div class="row2">
              <label class="field">
                <span>竞赛名称（横幅主标题）</span>
                <input v-model="form.title" maxlength="60" placeholder="例如：AMC8 美国数学竞赛" required />
              </label>
              <label class="field">
                <span>英文名称</span>
                <input v-model="form.titleEn" maxlength="80" placeholder="American Mathematics Competitions 8" />
              </label>
            </div>
            <div class="row3">
              <label class="field">
                <span>标识 slug（小程序路由）</span>
                <input v-model="form.slug" maxlength="40" placeholder="amc8" required :disabled="!!form.id" />
              </label>
              <label class="field">
                <span>缩写徽章</span>
                <input v-model="form.badge" maxlength="16" placeholder="AMC8" />
              </label>
              <label class="field">
                <span>分类</span>
                <select v-model="form.category">
                  <option v-for="opt in categoryOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>横幅胶囊文案</span>
              <input v-model="form.tagline" maxlength="40" placeholder="全球广受认可的初中数学竞赛" />
            </label>
            <label class="field">
              <span>合集列表摘要</span>
              <input v-model="form.summary" maxlength="80" placeholder="出现在赛事合集卡片上" />
            </label>
            <div class="row3">
              <label class="field">
                <span>标签（逗号分隔）</span>
                <input v-model="tagsText" maxlength="60" placeholder="高含金量, 初中" />
              </label>
              <label class="field">
                <span>考试日</span>
                <input v-model="form.examDate" type="date" />
              </label>
              <label class="field">
                <span>结束日（可空，默认用考试日）</span>
                <input v-model="form.endDate" type="date" />
              </label>
            </div>
            <p class="hint">结束日 / 考试日早于今天 → 小程序底部按钮自动变为「已结束」。</p>
            <div class="row3">
              <label class="field">
                <span>报名链接（可空）</span>
                <input v-model="form.registerUrl" placeholder="https://..." />
              </label>
              <label class="field">
                <span>排序</span>
                <input v-model.number="form.sort" type="number" />
              </label>
              <label class="check mid">
                <input v-model="form.enabled" type="checkbox" />
                <span>在小程序显示</span>
              </label>
            </div>
          </div>

          <div v-show="section === 'stats'" class="pane">
            <p class="hint">对应详情页横幅下方四个格子。</p>
            <div class="row4">
              <label class="field">
                <span>适合年级</span>
                <input v-model="form.grades" maxlength="20" placeholder="G6-G8" />
              </label>
              <label class="field">
                <span>考试时长</span>
                <input v-model="form.duration" maxlength="20" placeholder="40 分钟" />
              </label>
              <label class="field">
                <span>题目数量</span>
                <input v-model="form.questionCount" maxlength="20" placeholder="25 题" />
              </label>
              <label class="field">
                <span>题型</span>
                <input v-model="form.questionType" maxlength="20" placeholder="单项选择" />
              </label>
            </div>
          </div>

          <div v-show="section === 'intro'" class="pane">
            <p class="hint">对应小程序 Tab「赛事介绍」：简介、对象、内容、时间轴、奖项摘要。</p>
            <label class="field">
              <span>赛事简介</span>
              <textarea v-model="form.intro" rows="5" placeholder="一段介绍文字，会显示在详情页正文" />
            </label>
            <label class="field">
              <span>参赛对象</span>
              <textarea v-model="form.audience" rows="3" placeholder="适合年级与年龄要求" />
            </label>
            <label class="field">
              <span>考试内容</span>
              <textarea v-model="form.examContent" rows="3" placeholder="考查范围" />
            </label>

            <div class="list-head">
              <strong>重要时间节点（横向时间轴）</strong>
              <button class="btn tiny" type="button" @click="form.milestones.push({ label: '', date: '', key: '' })">+ 节点</button>
            </div>
            <div v-for="(item, index) in form.milestones" :key="`m-${index}`" class="list-row">
              <input v-model="item.label" placeholder="报名开始" />
              <input v-model="item.date" placeholder="2026.01.22" />
              <select v-model="item.key">
                <option value="">普通</option>
                <option value="exam">考试高亮</option>
              </select>
              <ActionBtn icon="trash" tip="删除" tone="danger" @click="form.milestones.splice(index, 1)" />
            </div>
            <p v-if="!form.milestones.length" class="muted soft">还没有时间节点，建议至少加「报名 / 考试 / 出分」</p>

            <div class="list-head" style="margin-top:18px">
              <strong>奖项摘要（介绍 Tab 内也会展示）</strong>
              <button class="btn tiny" type="button" @click="section = 'awards'">去奖项 Tab 编辑 →</button>
            </div>
          </div>

          <div v-show="section === 'awards'" class="pane">
            <p class="hint">对应小程序 Tab「奖项设置」，也会出现在「赛事介绍」底部。</p>
            <div class="list-head">
              <strong>奖项列表</strong>
              <button class="btn tiny" type="button" @click="form.awards.push({ name: '', desc: '' })">+ 奖项</button>
            </div>
            <div v-for="(item, index) in form.awards" :key="`a-${index}`" class="list-row awards">
              <input v-model="item.name" placeholder="Distinction" />
              <input v-model="item.desc" placeholder="全球前 1%" />
              <ActionBtn icon="trash" tip="删除" tone="danger" @click="form.awards.splice(index, 1)" />
            </div>
            <p v-if="!form.awards.length" class="muted soft">还没有奖项</p>
          </div>

          <div v-show="section === 'schedule'" class="pane">
            <p class="hint">对应小程序 Tab「考试安排」，支持 Markdown。</p>
            <MarkdownField v-model="form.scheduleMd" />
          </div>

          <div v-show="section === 'advice'" class="pane">
            <p class="hint">对应小程序 Tab「备考建议」，支持 Markdown。</p>
            <MarkdownField v-model="form.adviceMd" />
          </div>

          <div v-show="section === 'faq'" class="pane">
            <p class="hint">对应小程序 Tab「常见问题」。</p>
            <div class="list-head">
              <strong>问答列表</strong>
              <button class="btn tiny" type="button" @click="form.faq.push({ q: '', a: '' })">+ 问答</button>
            </div>
            <div v-for="(item, index) in form.faq" :key="`f-${index}`" class="faq-row">
              <input v-model="item.q" placeholder="问题" />
              <textarea v-model="item.a" rows="3" placeholder="回答" />
              <ActionBtn icon="trash" tip="删除" tone="danger" @click="form.faq.splice(index, 1)" />
            </div>
            <p v-if="!form.faq.length" class="muted soft">还没有 FAQ</p>
          </div>

          <div class="foot-actions">
            <button class="btn" type="button" @click="closeEditor">取消</button>
            <button class="btn primary" type="button" :disabled="saving" @click="save">
              {{ saving ? '保存中…' : '保存内容页' }}
            </button>
          </div>
        </article>
      </div>
    </PageLoad>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import ActionBtn from '../components/ActionBtn.vue';
import MarkdownField from '../components/MarkdownField.vue';
import PageLoad from '../components/PageLoad.vue';
import { api } from '../api';
import { usePageLoad } from '../composables/usePageLoad';
import { notify } from '../notify';

const { loading, ready, error, run } = usePageLoad();
const list = ref([]);
const categoryOptions = ref([]);
const templates = ref([]);
const form = ref(null);
const saving = ref(false);
const section = ref('basic');
const templateSlug = ref('');
const tabs = [
  { id: 'basic', label: '1. 基础信息', hint: '标题 / 考试日 / 报名' },
  { id: 'stats', label: '2. 速览四栏', hint: '年级时长题型' },
  { id: 'intro', label: '3. 赛事介绍', hint: '简介·对象·时间轴' },
  { id: 'awards', label: '4. 奖项设置', hint: 'Distinction 等' },
  { id: 'schedule', label: '5. 考试安排', hint: 'Markdown' },
  { id: 'advice', label: '6. 备考建议', hint: 'Markdown' },
  { id: 'faq', label: '7. 常见问题', hint: 'Q&A' },
];

const sectionMeta = computed(() => {
  const map = {
    basic: { label: '基础信息', desc: '控制横幅标题、列表卡片与报名按钮。' },
    stats: { label: '速览四栏', desc: '详情页顶部四个关键数据。' },
    intro: { label: '赛事介绍', desc: '小程序默认 Tab 的正文内容。' },
    awards: { label: '奖项设置', desc: '奖项 Tab 与介绍页底部列表。' },
    schedule: { label: '考试安排', desc: '考试安排 Tab 的 Markdown 正文。' },
    advice: { label: '备考建议', desc: '备考建议 Tab 的 Markdown 正文。' },
    faq: { label: '常见问题', desc: 'FAQ Tab 的问答列表。' },
  };
  return map[section.value] || map.basic;
});

const tagsText = computed({
  get: () => (form.value?.tags || []).join(', '),
  set: (value) => {
    if (!form.value) return;
    form.value.tags = String(value || '')
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
  },
});

async function boot() {
  await run(async () => {
    const data = await api.eventContests();
    list.value = data.list || [];
    categoryOptions.value = data.categoryOptions || [];
    templates.value = data.templates || [];
  });
}

function blankForm() {
  return {
    title: '',
    titleEn: '',
    slug: '',
    badge: '',
    category: 'math',
    tagline: '',
    summary: '',
    tags: [],
    grades: '',
    duration: '',
    questionCount: '',
    questionType: '',
    intro: '',
    audience: '',
    examContent: '',
    milestones: [],
    awards: [],
    scheduleMd: '',
    adviceMd: '',
    faq: [],
    registerUrl: '',
    examDate: '',
    endDate: '',
    sort: (list.value.length + 1) * 10,
    enabled: true,
  };
}

function openForm(item) {
  section.value = item ? 'intro' : 'basic';
  templateSlug.value = '';
  form.value = item
    ? {
        id: item.id,
        title: item.title || '',
        titleEn: item.titleEn || '',
        slug: item.slug || '',
        badge: item.badge || '',
        category: item.category || 'math',
        tagline: item.tagline || '',
        summary: item.summary || '',
        tags: [...(item.tags || [])],
        grades: item.grades || '',
        duration: item.duration || '',
        questionCount: item.questionCount || '',
        questionType: item.questionType || '',
        intro: item.intro || '',
        audience: item.audience || '',
        examContent: item.examContent || '',
        milestones: (item.milestones || []).map((m) => ({
          label: m.label || '',
          date: m.date || '',
          key: m.key || '',
        })),
        awards: (item.awards || []).map((a) => ({ name: a.name || '', desc: a.desc || '' })),
        scheduleMd: item.scheduleMd || '',
        adviceMd: item.adviceMd || '',
        faq: (item.faq || []).map((f) => ({ q: f.q || '', a: f.a || '' })),
        registerUrl: item.registerUrl || '',
        examDate: item.examDate || '',
        endDate: item.endDate || '',
        sort: item.sort || 0,
        enabled: item.enabled !== false,
      }
    : blankForm();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeEditor() {
  form.value = null;
  section.value = 'basic';
}

async function applyTemplate() {
  if (!form.value || !templateSlug.value) return;
  try {
    const tpl = await api.eventContestTemplate(templateSlug.value);
    const keepId = form.value.id;
    const keepSlug = form.value.slug;
    form.value = {
      ...blankForm(),
      ...tpl,
      id: keepId,
      slug: keepId ? keepSlug : tpl.slug,
      tags: [...(tpl.tags || [])],
      milestones: (tpl.milestones || []).map((m) => ({ ...m })),
      awards: (tpl.awards || []).map((a) => ({ ...a })),
      faq: (tpl.faq || []).map((f) => ({ ...f })),
      enabled: true,
    };
    section.value = 'intro';
    notify.success(`已填充「${tpl.title}」模板，可继续修改各 Tab`);
  } catch (err) {
    notify.error(err.message || '模板加载失败');
  }
}

async function save() {
  if (!form.value || saving.value) return;
  if (!String(form.value.title || '').trim()) {
    section.value = 'basic';
    notify.error('请填写竞赛名称');
    return;
  }
  if (!String(form.value.slug || '').trim()) {
    section.value = 'basic';
    notify.error('请填写 slug');
    return;
  }
  saving.value = true;
  try {
    await api.saveEventContest(form.value);
    notify.success('内容页已保存，小程序刷新即可看到');
    form.value = null;
    await boot();
  } catch (err) {
    notify.error(err.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function askRemove(item) {
  if (!(await notify.confirm({ title: '删除竞赛', message: `确定删除「${item.title}」？`, danger: true }))) return;
  await api.deleteEventContest(item.id);
  if (form.value?.id === item.id) form.value = null;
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
.muted.soft { margin: 8px 0 0; }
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
.tag.closed { color: #667085; background: #f2f4f7; }
.tag.ok { color: #067647; background: #ecfdf3; }
.tag.off { color: #667085; background: #f2f4f7; }
.bars { display: flex; flex-wrap: wrap; gap: 6px; }
.bar {
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: #f2f4f7;
  color: #98a2b3;
  font-size: 11px;
  font-weight: 650;
  line-height: 22px;
}
.bar.on { background: #eff6ff; color: #2563eb; }

.editor {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.side {
  position: sticky;
  top: 16px;
  padding: 14px;
  display: grid;
  gap: 8px;
}
.side-head strong { display: block; font-size: 15px; color: #111827; }
.side-item {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.side-item span { color: #344054; font-size: 13px; font-weight: 650; }
.side-item em { color: #98a2b3; font-style: normal; font-size: 11px; }
.side-item.on {
  background: #eff6ff;
  border-color: #bfdbfe;
}
.side-item.on span { color: #1d4ed8; }
.tpl-box {
  display: grid;
  gap: 6px;
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid #eef2f6;
  color: #667085;
  font-size: 12px;
}
.tpl-box select {
  height: 36px;
  padding: 0 10px;
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  background: #fff;
}
.side-actions {
  display: grid;
  gap: 8px;
  margin-top: 10px;
  padding-top: 12px;
  border-top: 1px solid #eef2f6;
}

.main { padding: 20px 22px 24px; }
.main-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid #eef2f6;
}
.main-head h2 { margin: 0; font-size: 18px; color: #111827; }
.main-head p { margin: 6px 0 0; color: #667085; font-size: 13px; }
.pill {
  flex-shrink: 0;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: #f2f4f7;
  color: #667085;
  font-size: 12px;
  line-height: 28px;
}
.pane { display: grid; gap: 14px; }
.row2, .row3, .row4 { display: grid; gap: 12px; }
.row2 { grid-template-columns: 1fr 1fr; }
.row3 { grid-template-columns: 1fr 1fr 1fr; }
.row4 { grid-template-columns: repeat(4, 1fr); }
.field { display: grid; gap: 6px; }
.field span { color: #667085; font-size: 13px; }
.field input, .field select, .field textarea {
  width: 100%;
  padding: 0 12px;
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  background: #fff;
  font: inherit;
}
.field input, .field select { height: 40px; }
.field textarea { padding: 10px 12px; resize: vertical; min-height: 88px; }
.hint { margin: 0; color: #98a2b3; font-size: 12px; line-height: 1.5; }
.check { display: flex; align-items: center; gap: 8px; color: #344054; }
.check.mid { align-self: end; height: 40px; }
.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.list-row, .faq-row {
  display: grid;
  gap: 8px;
  align-items: center;
  padding: 10px;
  border: 1px solid #eef2f6;
  border-radius: 12px;
  background: #fafbfc;
}
.list-row { grid-template-columns: 1.2fr 1fr 120px auto; }
.list-row.awards { grid-template-columns: 1fr 1.4fr auto; }
.faq-row { grid-template-columns: 1fr auto; }
.faq-row textarea { grid-column: 1 / -1; }
.list-row input, .list-row select, .faq-row input, .faq-row textarea {
  height: 36px;
  padding: 0 10px;
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  background: #fff;
  font: inherit;
}
.faq-row textarea { height: auto; padding: 8px 10px; }
.foot-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid #eef2f6;
}
@media (max-width: 1100px) {
  .editor { grid-template-columns: 1fr; }
  .side { position: static; }
  .row2, .row3, .row4, .list-row, .list-row.awards { grid-template-columns: 1fr; }
}
</style>
