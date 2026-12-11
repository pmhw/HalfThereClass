<template>
  <section class="svc-page">
    <div class="page-head">
      <div>
        <h1>服务导航</h1>
        <p>配置小程序「服务」侧栏分类与内容。每条可选<strong>外链</strong>（web-view 打开）或<strong>Markdown 文章</strong>，无需登录即可浏览。</p>
      </div>
      <div class="actions">
        <button class="btn" type="button" @click="openGroup()">新增分组</button>
        <button class="btn primary" type="button" :disabled="!activeId" @click="openLink()">新增内容</button>
      </div>
    </div>

    <PageLoad :loading="loading" :ready="ready" :error="error" :columns="4" @retry="boot">
      <div class="svc-layout">
        <aside class="card side">
          <div class="pane-head">
            <strong>侧边分组</strong>
            <button class="btn tiny" type="button" @click="openGroup()">+ 分组</button>
          </div>
          <button
            v-for="item in groups"
            :key="item.id"
            type="button"
            class="group-item"
            :class="{ on: activeId === item.id, off: !item.enabled }"
            @click="activeId = item.id"
          >
            <span class="name">{{ item.name }}</span>
            <em>{{ (item.links || []).length }}</em>
            <span class="ops" @click.stop>
              <ActionBtn icon="pencil" tip="编辑分组" @click="openGroup(item)" />
              <ActionBtn icon="trash" tip="删除分组" tone="danger" @click="askRemoveGroup(item)" />
            </span>
          </button>
          <p v-if="!groups.length" class="empty">还没有分组，请先新增侧边分类（如：应用、课表、认证）</p>
        </aside>

        <article class="card main">
          <div class="pane-head">
            <div>
              <strong>{{ activeGroup?.name || '请选择分组' }}</strong>
              <p class="muted">{{ links.length }} 条内容 · 仅启用的会显示在小程序</p>
            </div>
            <button class="btn primary" type="button" :disabled="!activeId" @click="openLink()">新增内容</button>
          </div>

          <table v-if="links.length">
            <thead>
              <tr>
                <th>标题</th>
                <th>类型</th>
                <th>摘要 / 链接</th>
                <th>排序</th>
                <th>状态</th>
                <th style="width:120px">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in links" :key="item.id">
                <td>
                  <b>{{ item.title }}</b>
                  <div v-if="item.subtitle" class="muted">{{ item.subtitle }}</div>
                </td>
                <td>
                  <span class="tag" :class="item.type === 'article' ? 'art' : 'link'">
                    {{ item.type === 'article' ? '文章' : '外链' }}
                  </span>
                </td>
                <td class="url-cell">
                  <a v-if="item.type !== 'article' && item.url" :href="absoluteUrl(item.url)" target="_blank" rel="noreferrer">{{ item.url }}</a>
                  <span v-else class="muted">Markdown 正文</span>
                </td>
                <td>{{ item.sort }}</td>
                <td>
                  <span class="tag" :class="item.enabled ? 'ok' : 'off'">{{ item.enabled ? '显示' : '隐藏' }}</span>
                </td>
                <td>
                  <ActionBtn icon="pencil" tip="编辑" @click="openLink(item)" />
                  <ActionBtn icon="trash" tip="删除" tone="danger" @click="askRemoveLink(item)" />
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="empty">{{ activeId ? '这个分组还没有内容，点右上角新增' : '先在左侧选一个分组' }}</p>
        </article>
      </div>
    </PageLoad>

    <PageModal :open="!!groupForm" size="narrow" :title="groupForm?.id ? '编辑分组' : '新增分组'" icon="list" @close="groupForm = null">
      <form v-if="groupForm" class="form" @submit.prevent="saveGroup">
        <label class="field">
          <span>名称</span>
          <input v-model="groupForm.name" maxlength="20" placeholder="例如：应用" required />
        </label>
        <label class="field">
          <span>排序</span>
          <input v-model.number="groupForm.sort" type="number" />
        </label>
        <label class="check">
          <input v-model="groupForm.enabled" type="checkbox" />
          <span>在小程序显示</span>
        </label>
        <div class="modal-actions">
          <button class="btn" type="button" @click="groupForm = null">取消</button>
          <button class="btn primary" type="submit" :disabled="saving">保存</button>
        </div>
      </form>
    </PageModal>

    <PageModal
      :open="!!linkForm"
      size="wide"
      :title="linkForm?.id ? '编辑内容' : '新增内容'"
      icon="book"
      @close="linkForm = null"
    >
      <form v-if="linkForm" class="form link-form" @submit.prevent="saveLink">
        <div class="row2">
          <label class="field">
            <span>标题</span>
            <input v-model="linkForm.title" maxlength="40" placeholder="显示名称" required />
          </label>
          <label class="field">
            <span>副标题</span>
            <input v-model="linkForm.subtitle" maxlength="60" placeholder="选填，一行说明" />
          </label>
        </div>

        <div class="type-switch">
          <button type="button" :class="{ on: linkForm.type === 'link' }" @click="linkForm.type = 'link'">外链（web-view）</button>
          <button type="button" :class="{ on: linkForm.type === 'article' }" @click="linkForm.type = 'article'">Markdown 文章</button>
        </div>

        <label v-if="linkForm.type === 'link'" class="field">
          <span>链接地址</span>
          <input v-model="linkForm.url" placeholder="https://... 或站内路径 /m/camp" required />
        </label>

        <div v-else class="md-wrap">
          <MarkdownField v-model="linkForm.content" upload-images />
        </div>

        <div class="cover-row">
          <label class="field grow">
            <span>封面图（选填，列表缩略图）</span>
            <input v-model="linkForm.cover" placeholder="/uploads/services/... 或 https://" />
          </label>
          <label class="cover-upload" :class="{ busy: coverUploading }">
            {{ coverUploading ? '上传中…' : '上传封面' }}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="coverUploading" @change="onCoverPick" />
          </label>
          <img v-if="linkForm.cover" class="cover-preview" :src="absoluteUrl(linkForm.cover)" alt="" />
          <label class="field narrow">
            <span>排序</span>
            <input v-model.number="linkForm.sort" type="number" />
          </label>
          <label class="check mid">
            <input v-model="linkForm.enabled" type="checkbox" />
            <span>在小程序显示</span>
          </label>
        </div>

        <div class="modal-actions">
          <button class="btn" type="button" @click="linkForm = null">取消</button>
          <button class="btn primary" type="submit" :disabled="saving">保存</button>
        </div>
      </form>
    </PageModal>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '../api';
import { notify } from '../notify';
import ActionBtn from '../components/ActionBtn.vue';
import MarkdownField from '../components/MarkdownField.vue';
import PageLoad from '../components/PageLoad.vue';
import PageModal from '../components/PageModal.vue';
import { usePageLoad } from '../composables/usePageLoad';

const groups = ref([]);
const activeId = ref(null);
const groupForm = ref(null);
const linkForm = ref(null);
const saving = ref(false);
const coverUploading = ref(false);
const { loading, ready, error, run } = usePageLoad();

const activeGroup = computed(() => groups.value.find((item) => item.id === activeId.value) || null);
const links = computed(() => activeGroup.value?.links || []);

function absoluteUrl(url) {
  if (!url) return '#';
  if (/^https?:\/\//i.test(url)) return url;
  return url;
}

async function onCoverPick(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !linkForm.value || coverUploading.value) return;
  if (!/^image\//.test(file.type)) {
    notify.error('请选择图片文件');
    return;
  }
  coverUploading.value = true;
  try {
    const { url } = await api.uploadServiceNavImage(file);
    linkForm.value.cover = url || '';
  } catch (err) {
    notify.error(err?.message || '封面上传失败');
  } finally {
    coverUploading.value = false;
  }
}

async function boot() {
  await run(async () => {
    const data = await api.serviceNav();
    groups.value = data.groups || [];
    if (!activeId.value || !groups.value.some((item) => item.id === activeId.value)) {
      activeId.value = groups.value[0]?.id || null;
    }
  });
}

function openGroup(item) {
  groupForm.value = item
    ? { id: item.id, name: item.name, sort: item.sort, enabled: item.enabled !== false }
    : { name: '', sort: groups.value.length, enabled: true };
}

function openLink(item) {
  if (!activeId.value && !item) return;
  linkForm.value = item
    ? {
        id: item.id,
        groupId: item.groupId || activeId.value,
        title: item.title,
        subtitle: item.subtitle || '',
        type: item.type === 'article' ? 'article' : 'link',
        url: item.url || 'https://',
        content: item.content || '',
        cover: item.cover || '',
        sort: item.sort,
        enabled: item.enabled !== false,
      }
    : {
        groupId: activeId.value,
        title: '',
        subtitle: '',
        type: 'link',
        url: 'https://',
        content: '',
        cover: '',
        sort: links.value.length,
        enabled: true,
      };
}

async function saveGroup() {
  if (!groupForm.value || saving.value) return;
  saving.value = true;
  try {
    await api.saveServiceNavGroup(groupForm.value);
    groupForm.value = null;
    await boot();
  } catch (err) {
    notify.error(err.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function saveLink() {
  if (!linkForm.value || saving.value) return;
  saving.value = true;
  try {
    await api.saveServiceNavLink(linkForm.value);
    linkForm.value = null;
    await boot();
  } catch (err) {
    notify.error(err.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function askRemoveGroup(item) {
  if (!(await notify.confirm({ title: '删除分组', message: `确定删除「${item.name}」及其全部内容？`, danger: true }))) return;
  await api.deleteServiceNavGroup(item.id);
  if (activeId.value === item.id) activeId.value = null;
  await boot();
}

async function askRemoveLink(item) {
  if (!(await notify.confirm({ title: '删除内容', message: `确定删除「${item.title}」？`, danger: true }))) return;
  await api.deleteServiceNavLink(item.id);
  await boot();
}

onMounted(boot);
</script>

<style scoped>
.svc-layout {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 16px;
  align-items: start;
}
.side, .main { padding: 0; overflow: hidden; }
.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
}
.pane-head .muted { margin: 4px 0 0; color: #98a2b3; font-size: 12px; }
.group-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border: 0;
  border-bottom: 1px solid #f1f5f9;
  background: #fff;
  text-align: left;
  cursor: pointer;
}
.group-item.on { background: #eef4ff; }
.group-item.off .name { color: #98a2b3; }
.group-item .name { flex: 1; font-weight: 650; color: #111827; }
.group-item em { color: #98a2b3; font-style: normal; font-size: 12px; }
.group-item .ops { display: flex; gap: 4px; opacity: 0; }
.group-item:hover .ops, .group-item.on .ops { opacity: 1; }
.main table { width: 100%; }
.url-cell { max-width: 360px; word-break: break-all; font-size: 12px; }
.url-cell a { color: #2563eb; }
.tag { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; }
.tag.ok { background: #e9f9ef; color: #16a34a; }
.tag.off { background: #f3f5f8; color: #98a2b3; }
.tag.link { background: #eef4ff; color: #2563eb; }
.tag.art { background: #f3e8ff; color: #7c3aed; }
.form { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 8px; }
.link-form { min-height: 520px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field span { color: #667085; font-size: 13px; }
.field input {
  height: 40px; border: 1px solid var(--line); border-radius: 10px; padding: 0 12px;
}
.check { display: flex; align-items: center; gap: 8px; color: #344054; }
.check.mid { align-self: end; height: 40px; }
.row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.cover-row {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}
.cover-row .grow { flex: 1.4; min-width: 220px; }
.cover-row .narrow { width: 100px; flex-shrink: 0; }
.cover-upload {
  position: relative;
  overflow: hidden;
  height: 40px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  color: #2563eb;
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}
.cover-upload.busy { opacity: 0.65; pointer-events: none; }
.cover-upload input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.cover-preview {
  width: 64px;
  height: 48px;
  border-radius: 8px;
  object-fit: cover;
  background: #eef2f7;
  border: 1px solid var(--line);
}
.type-switch {
  display: inline-flex;
  padding: 4px;
  border-radius: 12px;
  background: #f3f5f8;
  gap: 4px;
  width: fit-content;
}
.type-switch button {
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #667085;
  font-weight: 600;
  cursor: pointer;
}
.type-switch button.on { background: #fff; color: #2563eb; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08); }
.md-wrap { flex: 1; min-height: 420px; display: flex; flex-direction: column; }
.md-wrap :deep(.md-editor) { flex: 1; min-height: 420px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.empty { padding: 40px 16px; text-align: center; color: #98a2b3; }
@media (max-width: 900px) {
  .svc-layout { grid-template-columns: 1fr; }
  .row2 { grid-template-columns: 1fr; }
  .cover-row .grow, .cover-row .narrow { width: 100%; min-width: 0; }
}
</style>
