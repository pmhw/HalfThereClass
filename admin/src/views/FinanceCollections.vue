<template>
  <section class="collections" :aria-busy="busy">
    <header class="page-head">
      <div>
        <h1>支付中心</h1>
        <p>自有业务共用微信商户号，订单与商品按业务商户区分。</p>
      </div>
      <button class="btn" :disabled="busy" @click="load()">{{ busy ? '处理中…' : '刷新' }}</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status" class="good">{{ notice }}</p>
    <PaymentSetup v-if="data && !data.scoped" :info="data" :busy="busy" :run="load" :error="error" />
    <template v-if="app">
      <article class="card row">
        <label
          >业务商户
          <select :value="app.id" :disabled="busy" @change="load({ app: $event.target.value, offset: 0 })">
            <option v-for="a in data.apps" :key="a.id" :value="a.id">
              {{ a.name || a.id }} · {{ a.id }}
            </option>
          </select>
        </label>
        <strong :class="app.enabled ? 'good' : 'warn'">{{ app.enabled ? '收款中' : '已停用' }}</strong>
        <span>配置 v{{ data.version }}</span>
        <button v-if="!data.scoped" class="btn" :disabled="busy || data.configured === false" @click="toggle">
          {{ app.enabled ? '停用' : '启用' }}收款
        </button>
      </article>
      <details v-if="data.manage" class="card owners">
        <summary>
          退款账号 ·
          {{
            data.operators?.find((u) => u.id === data.owner)?.username ||
            (data.owner ? '原账号不可用' : '未绑定')
          }}
        </summary>
        <p>
          超级管理员每笔退款需验证财务密码，无需绑定。商户账号仅可退本商户订单，每个账号仅绑定一个商户。商户专用账号请在「管理员」中只勾选「商户退款」，不要授予全平台收款权限。
        </p>
        <label
          >退款账号<select :value="data.owner ?? ''" :disabled="busy" @change="bind($event)">
            <option value="">解除绑定</option>
            <option
              v-if="data.owner && !data.operators?.some((u) => u.id === data.owner)"
              :value="data.owner"
              disabled
            >
              原账号不可用
            </option>
            <option v-for="u in data.operators" :key="u.id" :value="u.id">
              {{ u.name }} · {{ u.username }}
            </option>
          </select></label
        >
      </details>
      <RefundDialog
        ref="refund"
        :require-pin="data.manage"
        :merchant="app.name || app.id"
        :run="load"
        :busy="busy"
        :error="error"
        @submitted="onSubmitted"
      />
      <div class="kpi-grid">
        <article v-for="[title, value] in metrics" :key="title" class="card kpi">
          <div class="label">{{ title }}</div>
          <div class="value">{{ value }}</div>
        </article>
      </div>
      <article class="card">
        <div class="row">
          <button
            v-for="(label, i) in data.scoped ? tabs.slice(0, 1) : tabs"
            :key="label"
            class="btn"
            :aria-pressed="tab === i"
            @click="tab = i"
          >
            {{ label }}
          </button>
          <button v-if="tab === 1" class="btn primary" :disabled="busy" @click="edit()">新增商品</button>
        </div>
        <div v-if="tab === 0" class="scroll" tabindex="0" role="region" aria-label="收款订单">
          <table>
            <thead>
              <tr>
                <th>业务订单号</th>
                <th>商品</th>
                <th class="num">金额</th>
                <th>退款</th>
                <th>支付状态</th>
                <th>支付时间</th>
                <th>业务通知</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="o in data.orders" :key="o.id">
                <td>
                  {{ o.ref }}<small>{{ o.id }} · v{{ o.version }}</small>
                </td>
                <td>{{ o.name }}</td>
                <td class="num">{{ money(o.cents) }}</td>
                <td>
                  <template v-if="o.paid">
                    <button
                      v-if="data.canRefund && o.available && !o.reserved"
                      type="button"
                      class="btn"
                      :disabled="busy"
                      @click="refund.open(o)"
                    >
                      申请退款
                    </button>
                    <span v-else-if="o.reserved" class="warn"
                      >{{ refundStates[o.refunds[0].state] }} {{ money(o.reserved) }}</span
                    >
                    <span v-else-if="o.available === 0">已全额退款</span>
                    <small v-if="o.available > 0">可退 {{ money(o.available) }}</small>
                    <details v-if="o.refunds?.length" class="records">
                      <summary>
                        {{ o.refunded ? '已退 ' + money(o.refunded) : refundStates[o.refunds[0].state] }} ·
                        {{ o.refunds.length }} 笔
                      </summary>
                      <section v-for="r in o.refunds" :key="r.id">
                        {{ money(r.cents) }} · {{ refundStates[r.state] }}
                        <small>{{ time(r.created) }}<br />{{ r.id }}</small>
                        <small class="warn" v-if="r.detail">{{ r.detail }}</small>
                      </section>
                    </details> </template
                  ><span v-else>—</span>
                </td>
                <td :class="{ good: o.paid }">
                  {{ o.paid ? '已支付' : o.expires * 1000 <= Date.now() ? '支付码过期' : '待支付' }}
                </td>
                <td>{{ time(o.paid) }}</td>
                <td>
                  <template v-if="o.paid && !o.delivered && !o.delivery"
                    ><span v-if="data.scoped">通知失败</span
                    ><button v-else class="btn warn" :disabled="busy" @click="retry(o)">
                      失败 · 重试
                    </button></template
                  >{{ !o.paid ? '—' : o.delivered ? '已送达' : o.delivery ? '等待通知' : '' }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!data.orders.length">该商户暂无订单</p>
        </div>
        <div v-if="tab === 0 && data.stats.total > 25" class="row">
          <button class="btn" :disabled="busy || !data.offset" @click="load({ offset: data.offset - 25 })">
            上一页
          </button>
          第 {{ data.offset / 25 + 1 }} 页
          <button
            class="btn"
            :disabled="busy || data.offset + 25 >= data.stats.total"
            @click="load({ offset: data.offset + 25 })"
          >
            下一页
          </button>
        </div>
        <div v-if="tab === 1" class="scroll" tabindex="0" role="region" aria-label="商品">
          <table>
            <thead>
              <tr>
                <th>商品名称</th>
                <th>编号</th>
                <th>业务类型</th>
                <th class="num">价格</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in app.products" :key="p.id">
                <td>{{ p.name }}</td>
                <td>{{ p.id }}</td>
                <td>{{ p.type }}</td>
                <td class="num">
                  {{ app.id === 'xingqiuyun' && p.type === 'xboard' ? '上限 ' : '' }}{{ money(p.cents) }}
                </td>
                <td>{{ p.enabled ? '已上架' : '已下架' }}</td>
                <td><button class="btn" :disabled="busy" @click="edit(p)">编辑</button></td>
              </tr>
            </tbody>
          </table>
          <p v-if="!app.products.length">暂无商品，请先新增商品并设置价格。</p>
        </div>
        <div v-if="tab === 2" class="scroll" tabindex="0" role="region" aria-label="中心日志">
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>事件</th>
                <th>关联记录</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(e, i) in data.events" :key="i">
                <td>{{ time(e.t) }}</td>
                <td>{{ e.event }}</td>
                <td>{{ e.ref }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
      <p v-if="!data.scoped">停用后将停止发起新支付，已付款订单继续通知。</p>
    </template>
    <dialog ref="dialog" @close="draft = null" aria-labelledby="edit-title" @cancel.prevent="close">
      <form v-if="draft && app" @submit.prevent="save">
        <h2 id="edit-title">{{ editing ? '编辑' : '新增' }}商品 · {{ app.name || app.id }}</h2>
        <label>商品名称<input v-model.trim="draft.name" autofocus required maxlength="40" /></label>
        <label
          >商品编号<input
            v-model="draft.id"
            :readonly="editing || app.id === 'xingqiuyun'"
            required
            pattern="[a-zA-Z0-9_\-]{1,64}"
            title="使用英文、数字、下划线或连字符"
        /></label>
        <label
          >业务类型<input
            v-model="draft.type"
            :readonly="app.id === 'xingqiuyun'"
            required
            pattern="[a-zA-Z0-9_\-]{1,64}"
            placeholder="例如 subscription"
        /></label>
        <label
          >{{ app.id === 'xingqiuyun' && draft.type === 'xboard' ? '单笔上限（元）' : '价格（元）'
          }}<input type="number" v-model="draft.price" required min="0.01" max="1000000" step="0.01"
        /></label>
        <label><input type="checkbox" v-model="draft.enabled" /> 上架销售</label>
        <p>调价只影响新订单。下架会暂停该商品未付款订单的支付。</p>
        <p role="alert" v-if="error">{{ error }}</p>
        <div class="row">
          <button type="button" class="btn" :disabled="busy" @click="close">取消</button
          ><button class="btn primary" :disabled="busy">保存商品</button>
        </div>
      </form>
    </dialog>
  </section>
</template>
<script setup>
import { computed, ref, onMounted, nextTick } from 'vue';
import RefundDialog from '../components/RefundDialog.vue';
import PaymentSetup from '../components/PaymentSetup.vue';
import { api } from '../api';
const data = ref(),
  busy = ref(false),
  error = ref(''),
  tab = ref(0),
  dialog = ref(),
  draft = ref(),
  editing = ref(false);
const refund = ref(),
  notice = ref('');
const refundStates = {
  QUEUED: '待提交',
  VERIFYING: '核对中',
  PROCESSING: '退款中',
  ABNORMAL: '微信异常',
  FAILED: '申请失败',
  CLOSED: '已关闭',
  SUCCESS: '退款成功',
};
function onSubmitted(refNo) {
  notice.value = '订单 ' + refNo + ' 的退款申请已提交，请刷新查看微信处理结果。';
}
async function bind(event) {
  const owner = Number(event.target.value) || null;
  event.target.value = data.value.owner ?? '';
  const account = data.value.operators.find((u) => u.id === owner);
  const msg = account
    ? '将「' +
      (app.value.name || app.value.id) +
      '」的退款权交给 ' +
      account.username +
      '，该账号可直接退回资金。'
    : '解除该商户的退款账号绑定？';
  if (confirm(msg)) await load({ action: 'bindOwner', owner, previous: data.value.owner });
}
const tabs = ['收款订单', '商品管理', '中心日志（全部商户）'];
const app = computed(() => data.value?.apps?.find((a) => a.id === data.value.selected));
const money = (c) => '¥' + (c / 100).toFixed(2);
const time = (t) => (t ? new Date(t * 1000).toLocaleString('zh-CN', { hour12: false }) : '—');
const metrics = computed(() => {
  const s = data.value.stats;
  return [
    ['已支付订单金额', money(s.cents)],
    ['订单总数', s.total],
    ['已支付', s.paid],
    ['通知未送达', s.pending || 0],
  ];
});
async function load(params = {}) {
  if (busy.value) return;
  busy.value = true;
  notice.value = '';
  error.value = '';
  try {
    const { issued, ...result } = await api.financeCollections({
      action: 'list',
      app: app.value?.id,
      offset: data.value?.offset || 0,
      version: data.value?.version,
      ...params,
    });
    if (result.scoped) tab.value = 0;
    data.value = result;
    return { issued };
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
function toggle() {
  const a = app.value;
  if (confirm('确认' + (a.enabled ? '停用' : '启用') + '「' + (a.name || a.id) + '」收款？'))
    load({ action: 'toggle', enabled: !a.enabled });
}
function retry(o) {
  if (confirm('确认重新通知订单 ' + o.ref + '？请先核对业务端发货状态。'))
    load({ action: 'retry', order: o.id });
}
let initial;
async function edit(p) {
  editing.value = !!p;
  error.value = '';
  draft.value = p
    ? { ...p, price: p.cents / 100 }
    : app.value.id === 'xingqiuyun'
      ? { id: 'subscription', name: '星球云订阅', type: 'xboard', price: '', enabled: true }
      : { id: '', name: '', type: '', price: '', enabled: true };
  initial = JSON.stringify(draft.value);
  await nextTick();
  dialog.value.showModal();
}
function close() {
  if (!busy.value && (JSON.stringify(draft.value) === initial || confirm('放弃未保存的商品修改？'))) {
    dialog.value.close();
    error.value = '';
  }
}
async function save() {
  const p = draft.value;
  if (!editing.value && app.value.products.some((x) => x.id === p.id)) {
    error.value = '商品编号已存在';
    return;
  }
  if (await load({ action: 'product', product: { ...p, cents: Math.round(p.price * 100) } }))
    dialog.value.close();
}
onMounted(() => load());
</script>
<style scoped>
.collections article:not(.kpi) {
  padding: 18px;
  min-width: 0;
}
summary {
  cursor: pointer;
  color: var(--primary);
  font-size: 14px;
}
.owners {
  margin-top: 16px;
  padding: 14px 18px;
}
.owners p {
  margin: 12px 0;
}
.records {
  margin-top: 6px;
}
.records section {
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}
.collections {
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.collections article,
.collections > p {
  margin-top: 16px;
}
.kpi-grid {
  margin-top: 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.row .primary,
.row > span {
  margin-left: auto;
}
.row [aria-pressed='true'] {
  color: var(--primary);
  background: var(--primary-soft);
  border-color: var(--primary);
}
.scroll {
  overflow: auto;
  margin-top: 16px;
}
table {
  width: 100%;
  white-space: nowrap;
  border-collapse: collapse;
}
th,
td {
  text-align: left;
  padding: 14px 12px;
  border-bottom: 1px solid var(--line);
}
.num {
  text-align: right;
}
small {
  display: block;
  margin-top: 6px;
}
small,
p,
.row > span {
  color: var(--muted);
  line-height: 1.6;
}
.good {
  color: #08744b;
}
.warn,
[role='alert'] {
  color: #b23818;
}
dialog {
  border: none;
  border-radius: 16px;
  padding: 24px;
  width: min(440px, 92vw);
  margin: auto;
  color: var(--text);
}
dialog::backdrop {
  background: #10182866;
}
form,
form label {
  display: grid;
  gap: 10px;
}
form label:has([type='checkbox']) {
  display: flex;
}
input:not([type='checkbox']),
select {
  border: 1px solid var(--line-strong);
  padding: 10px;
  border-radius: 8px;
  max-width: 100%;
  min-width: 0;
}
select {
  margin-left: 8px;
  max-width: 52vw;
}
@media (max-width: 750px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .kpi .value {
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  .row {
    gap: 8px;
  }
}
</style>
