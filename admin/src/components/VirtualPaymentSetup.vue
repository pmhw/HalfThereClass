<template>
  <article class="card virtual">
    <div class="headline">
      <div>
        <h3>
          星球云虚拟支付
          <span :class="{ ready: config.enabled }">{{
            config.enabled ? (config.env ? '沙箱' : '已启用') : '未启用'
          }}</span>
        </h3>
        <p>{{ config.goods?.length || 0 }} 个套餐已关联微信道具 · 新订单仅使用虚拟支付</p>
      </div>
      <button type="button" class="btn" :disabled="busy" @click="show">配置虚拟支付</button>
    </div>
    <dialog ref="dialog" aria-labelledby="xpay-title" @cancel.prevent="close" @close="draft = null">
      <form v-if="draft" @submit.prevent="save" autocomplete="off">
        <h2 id="xpay-title">虚拟支付配置</h2>
        <p>申请审核期间可保存草稿。确认微信后台已开通、道具已发布后再启用。密钥留空保留原值。</p>
        <div class="fields">
          <label
            >OfferID<input
              v-model.trim="draft.offerId"
              inputmode="numeric"
              pattern="[1-9][0-9]{0,31}"
              required
              :readonly="!!config.offerId && (config.liveKey || config.sandboxKey)"
          /></label>
          <label
            >支付环境<select v-model.number="draft.env">
              <option :value="1">沙箱（仅隔离测试）</option>
              <option :value="0">现网</option>
            </select></label
          >
          <label v-for="[k, title] in keys" :key="k"
            >{{ title }}
            <input
              v-model="draft[k]"
              type="password"
              autocomplete="new-password"
              :placeholder="config[k] ? '已配置，留空不变' : '未配置'"
              :maxlength="k === 'token' ? 32 : 128"
            />
          </label>
        </div>
        <p>消息推送选用明文 JSON，Token 与微信后台一致。回调地址</p>
        <code>{{ callback }}</code>
        <div class="headline">
          <h3>套餐与微信道具</h3>
          <button type="button" class="btn" :disabled="draft.goods.length >= 100" @click="add">
            添加套餐
          </button>
        </div>
        <p>套餐键由 XBoard 套餐 ID 和购买周期组成，例如 12:onetime 或 12:monthly。原价须与微信道具一致。</p>
        <fieldset v-for="(row, i) in draft.goods" :key="row.index">
          <legend>套餐 {{ i + 1 }}</legend>
          <div class="fields">
            <label>套餐键<input v-model.trim="row.sku" required placeholder="12:onetime" /></label>
            <label>商品名称<input v-model.trim="row.name" required maxlength="60" /></label>
            <label>微信道具 ID<input v-model.trim="row.productId" required maxlength="64" /></label>
            <label
              >原价（元）<input v-model.trim="row.yuan" inputmode="decimal" required placeholder="15.00"
            /></label>
          </div>
          <button class="btn" type="button" @click="draft.goods.splice(i, 1)">移除套餐</button>
        </fieldset>
        <label class="enable"><input v-model="draft.enabled" type="checkbox" />启用虚拟支付</label>
        <p v-if="!draft.enabled">保存为未启用时会同步停用星球云收款，历史订单仍可查单。</p>
        <p v-else>
          {{
            draft.env ? '沙箱不会开通真实套餐，仅可在隔离环境测试。' : '现网会产生真实交易。'
          }}
          还需在支付中心启用商户和商品。
        </p>
        <footer>
          <p v-if="problem || error" role="alert">{{ problem || error }}</p>
          <button class="btn" type="button" @click="close" :disabled="busy">取消</button>
          <button class="btn primary" :disabled="busy">{{ busy ? '保存中…' : '保存配置' }}</button>
        </footer>
      </form>
    </dialog>
  </article>
</template>
<script setup>
import { ref, nextTick } from 'vue';
const props = defineProps({ config: Object, run: Function, busy: Boolean, error: String });
const emit = defineEmits(['saved']);
const keys = [
  ['liveKey', '现网 AppKey'],
  ['sandboxKey', '沙箱 AppKey'],
  ['token', '推送 Token'],
  ['appSecret', '小程序 AppSecret（虚拟支付）'],
];
const callback = 'https://t.wisonenerge.com/api/pay-center/xpay/notify';
const draft = ref(null),
  dialog = ref(),
  problem = ref('');
let index = 0;
async function show() {
  const c = props.config;
  draft.value = {
    offerId: c.offerId || '',
    env: c.env ?? 1,
    enabled: !!c.enabled,
    goods: (c.goods || []).map((g) => ({ ...g, index: ++index, yuan: (g.price / 100).toFixed(2) })),
  };
  problem.value = '';
  await nextTick();
  dialog.value.showModal();
}
function close() {
  if (!props.busy) dialog.value.close();
}
function add() {
  draft.value.goods.push({ index: ++index, sku: '', name: '', productId: '', yuan: '' });
}
async function save() {
  if (props.busy) return;
  problem.value = '';
  const x = draft.value,
    goods = [];
  for (const { sku, name, productId, yuan } of x.goods) {
    if (
      !/^[1-9]\d{0,14}:[A-Za-z0-9_-]{1,48}$/.test(sku) ||
      !name ||
      !/^[A-Za-z0-9_.-]{1,64}$/.test(productId)
    )
      return (problem.value = '请核对套餐键、名称和道具 ID');
    if (goods.some((g) => g.sku === sku || g.productId === productId))
      return (problem.value = '套餐键和道具 ID 不可重复');
    if (!/^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(yuan) || Number(yuan) <= 0)
      return (problem.value = '请输入大于零的原价，最多两位小数');
    goods.push({ sku, name, productId, price: Math.round(Number(yuan) * 100) });
  }
  if (x.enabled && !goods.length) return (problem.value = '启用前请添加套餐');
  if (x.enabled && !x.env && !confirm('确认已开通虚拟支付并发布道具？保存后已启用的商户可发起真实收款。'))
    return;
  if (!x.enabled && props.config.enabled && !confirm('确认停用星球云虚拟支付及商户收款？')) return;
  const result = await props.run({ action: 'xpay', xpay: { ...x, goods } });
  for (const [k] of keys) x[k] = '';
  if (result) {
    close();
    emit('saved');
  }
}
</script>
<style scoped>
.virtual {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.headline,
footer,
.enable {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.headline {
  justify-content: space-between;
}
h2,
h3,
p {
  margin: 0;
}
h3 {
  font-size: 16px;
}
h3 span {
  display: inline-block;
  font-size: 12px;
  background: var(--bg);
  padding: 4px 8px;
  border-radius: 8px;
  font-weight: 500;
}
.ready {
  color: #04754c;
}
p,
code {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
dialog {
  width: min(680px, 94vw);
  max-height: 92dvh;
  margin: auto;
  border: none;
  border-radius: 16px;
  padding: 0;
  background: var(--surface);
  color: var(--text);
}
dialog::backdrop {
  background: #10182866;
}
form {
  padding: 20px 20px 0;
  display: grid;
  gap: 14px;
  grid-template-columns: minmax(0, 1fr);
}
.fields {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
label:not(.enable) {
  display: grid;
  gap: 6px;
  font-size: 13px;
}
input:not([type='checkbox']),
select {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  font-size: 16px;
  border-radius: 8px;
  padding: 10px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: inherit;
}
fieldset {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  margin: 0;
}
fieldset button {
  margin-top: 12px;
}
footer {
  position: sticky;
  bottom: 0;
  justify-content: flex-end;
  padding: 12px 0;
  background: var(--surface);
  border-top: 1px solid var(--line);
}
[role='alert'] {
  color: #ae301d;
  width: 100%;
}
@media (max-width: 540px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .btn {
    min-height: 44px;
  }
}
</style>
