<template>
  <dialog ref="dialog" aria-labelledby="refund-title" @cancel.prevent="close" @close="reset">
    <form v-if="order" @submit.prevent="submit">
      <h2 id="refund-title">{{ review ? '确认退款' : '申请退款' }}</h2>
      <p>{{ merchant }} · {{ order.name }}<br />业务订单号 {{ order.ref }}</p>
      <dl>
        <div>
          <dt>原订单金额</dt>
          <dd>{{ money(order.cents) }}</dd>
        </div>
        <div>
          <dt>已退金额</dt>
          <dd>{{ money(order.refunded) }}</dd>
        </div>
        <div>
          <dt>可退金额</dt>
          <dd>{{ money(order.available) }}</dd>
        </div>
      </dl>
      <template v-if="!review">
        <label for="refund-amount">退款金额（元）</label>
        <div class="amount">
          <input
            id="refund-amount"
            ref="field"
            v-model="amount"
            inputmode="decimal"
            autocomplete="off"
            maxlength="16"
            placeholder="请输入金额"
            :aria-invalid="!!amount && !valid"
            aria-describedby="refund-help"
          />
          <button type="button" class="btn" @click="fill">全部可退</button>
        </div>
        <p id="refund-help" aria-live="polite" :class="{ warn: amount && !valid }">{{ hint }}</p>
      </template>
      <template v-else>
        <div class="total">
          本次原路退回 <strong>{{ money(cents) }}</strong>
        </div>
        <p>确认后直接提交微信，无需平台审核。申请提交后无法撤销，退款结果以微信确认为准。</p>
        <p>退款不会自动撤销已发放的商品或订阅权益，请在业务端核对处理。</p>
        <template v-if="requirePin && !problem">
          <span>请输入六位财务密码</span>
          <PinInput ref="pinField" v-model="pin" label="财务密码" :disabled="busy" />
          <p v-if="pinError" role="alert" class="warn">{{ pinError }}</p>
        </template>
      </template>
      <p v-if="problem" role="alert" class="warn">{{ problem }}</p>
      <footer>
        <button class="btn" type="button" :disabled="busy" @click="close">取消</button>
        <button v-if="review && !problem" type="button" class="btn" :disabled="busy" @click="back">
          修改金额
        </button>
        <button v-if="problem" class="btn" type="button" :disabled="busy" @click="recheck">刷新订单</button>
        <button
          v-else
          :key="String(review)"
          :class="['btn', review ? 'refund-confirm' : 'primary']"
          :disabled="busy || !valid || (review && requirePin && pin.length !== 6)"
        >
          {{ busy ? '正在提交…' : review ? '确认原路退款' : '下一步' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
<script setup>
import { computed, ref, nextTick } from 'vue';
import PinInput from './PinInput.vue';
const pinField = ref();
const pin = ref('');
const pinError = ref('');
const props = defineProps({ requirePin: Boolean, run: Function, busy: Boolean, merchant: String, error: String });
const emit = defineEmits(['submitted']);
const dialog = ref(),
  field = ref(),
  order = ref(),
  amount = ref(''),
  review = ref(false),
  problem = ref('');
let refundId;
const money = (c) => '¥' + (c / 100).toFixed(2);
const cents = computed(() => {
  if (!/^(0|[1-9][0-9]{0,6})(\.[0-9]{1,2})?$/.test(amount.value)) return null;
  const [yuan, fen = ''] = amount.value.split('.');
  return Number(yuan) * 100 + Number(fen.padEnd(2, '0'));
});
const valid = computed(() => cents.value > 0 && cents.value <= order.value?.available);
const hint = computed(() => {
  if (!amount.value) return '最低 ¥0.01，最多两位小数';
  if (!cents.value) return '请输入大于零的金额，最多两位小数';
  if (!valid.value) return '退款金额不能超过 ' + money(order.value.available);
  return '退款后剩余可退 ' + money(order.value.available - cents.value);
});
async function open(o) {
  if (props.busy || !o.paid || !o.available || o.reserved) return;
  reset();
  order.value = o;
  refundId = crypto.randomUUID().replaceAll('-', '');
  await nextTick();
  dialog.value.showModal();
  field.value.focus();
}
function reset() {
  pin.value = pinError.value = '';
  order.value = null;
  amount.value = '';
  review.value = false;
  problem.value = '';
}
function close() {
  if (!props.busy) dialog.value.close();
}
function fill() {
  amount.value = (order.value.available / 100).toFixed(2);
  field.value.focus();
}
async function back() {
  pin.value = pinError.value = '';
  review.value = false;
  await nextTick();
  field.value.focus();
}
async function recheck() {
  close();
  await props.run();
}
async function submit() {
  if (props.busy || !valid.value || problem.value) return;
  if (!review.value) {
    review.value = true;
    await nextTick();
    if (props.requirePin) pinField.value.focus();
    else dialog.value.querySelector('footer button').focus();
    return;
  }
  if (props.requirePin && pin.value.length !== 6) return;
  pinError.value = '';
  const o = order.value;
  const result = await props.run({
    action: 'refund',
    ...(props.requirePin ? { pin: pin.value } : {}),
    order: o.id,
    refundId,
    cents: cents.value,
    remaining: o.available,
  });
  pin.value = '';
  if (!result && props.requirePin && props.error?.includes('财务密码不正确')) {
    pinError.value = props.error;
    pinField.value.focus();
    return;
  }
  if (!result) {
    problem.value = props.error || '结果待核对，请刷新订单后查看退款记录';
    return;
  }
  dialog.value.close();
  emit('submitted', o.ref);
}
defineExpose({ open });
</script>
<style scoped>
dialog {
  border: none;
  border-radius: 16px;
  margin: auto;
  padding: 24px;
  width: min(460px, 94vw);
  max-height: 92dvh;
  color: var(--text);
  background: var(--surface);
}
dialog::backdrop {
  background: #10182866;
}
form {
  display: grid;
  gap: 12px;
  min-width: 0;
}
h2 {
  font-size: 19px;
}
p,
dt {
  font-size: 14px;
  color: var(--muted);
  line-height: 1.55;
  overflow-wrap: anywhere;
  margin: 0;
}
dl {
  background: var(--primary-soft);
  border-radius: 10px;
  padding: 12px 16px;
  margin: 0;
  display: grid;
  gap: 8px;
}
dl div,
.amount,
.total,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
dd,
strong {
  font-variant-numeric: tabular-nums;
  margin: 0;
  font-weight: 600;
}
dl div:last-child dd {
  color: var(--primary);
}
input {
  padding: 10px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  font-size: 16px;
  flex: 1;
  min-width: 0;
}
.warn,
strong {
  color: #ae301d;
}
strong {
  font-size: 24px;
}
input[aria-invalid='true'] {
  border-color: #ae301d;
}
footer {
  justify-content: flex-end;
  flex-wrap: wrap;
  margin-top: 8px;
}
.refund-confirm {
  background: #b12f22;
  color: white;
  border-color: #b12f22;
}
.refund-confirm:hover:not(:disabled) {
  background: #92251b;
  color: white;
}
</style>
