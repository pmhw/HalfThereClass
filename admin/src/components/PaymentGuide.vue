<template>
  <section class="paydoc-guide">
    <nav role="tablist" aria-label="接入步骤" @keydown="navigate">
      <button
        v-for="(item, i) in topics"
        :key="item.id"
        type="button"
        role="tab"
        :id="'pay-doc-' + item.id"
        aria-controls="pay-doc-panel"
        :aria-selected="index === i"
        :tabindex="index === i ? 0 : -1"
        @click="index = i"
      >
        {{ item.title }}
      </button>
    </nav>
    <div id="pay-doc-panel" role="tabpanel" :aria-labelledby="'pay-doc-' + topic.id">
      <p v-if="topic.id === 'sign'">
        新增商户时由支付中心生成两把独立密钥，均为 64 位小写十六进制字符串。仅保存在业务服务端。请求用
        <b>PAY_REQUEST_KEY</b>，通知用 <b>PAY_NOTIFY_KEY</b>。<b>PAY_APP</b> 填业务编号。
      </p>
      <p v-else-if="topic.id === 'create'">
        同一商户使用唯一订单号 ref，重试沿用原单号。{{
          star
            ? '星球云使用 subscription，cents 为业务服务器结算的整数分，示例为 12 元，不能超过商品上限。'
            : '将 monthly 替换为已上架的商品编号。固定价格由支付中心确定。'
        }}
        保存返回的 id 和 cents，用 page、scene 生成小程序码，有效期 10 分钟。
      </p>
      <p v-else-if="topic.id === 'query'">
        提交原订单号 ref，使用查询路径重新签名。返回的 paid 表示支付状态，transaction
        为微信交易号。核对订单编号、商品和金额后再处理业务。
      </p>
      <p v-else>
        使用通知密钥校验原始正文。业务层须实现示例中的事务函数，原子去重随机数并核对本地订单、商品、金额和交易号。按中心订单
        id 幂等发货，首次提交成功或确认同笔已处理后返回 true。失败时返回非 2xx，等待重试。
      </p>
      <div class="paydoc-rule">
        <strong>{{ topic.id === 'notify' ? '通知签名' : '请求签名' }}</strong>
        <span>{{
          topic.id === 'notify'
            ? 'paid → X-App → X-Version → X-Time → X-Nonce → 原始正文'
            : 'POST → 接口路径 → X-App → X-Time → X-Nonce → 原始正文'
        }}</span>
      </div>
      <p class="paydoc-note">
        每项后都加 LF（含最后一项），按 UTF-8 编码。将密钥从十六进制解码为 32 字节，计算
        HMAC-SHA256，输出小写十六进制作为 X-Signature。
      </p>
      <div class="paydoc-snippet">
        <div class="paydoc-toolbar">
          <div role="group" aria-label="示例语言">
            <button
              type="button"
              v-for="(name, key) in languages"
              :key="key"
              :aria-pressed="lang === key"
              @click="lang = key"
            >
              {{ name }}
            </button>
          </div>
          <button type="button" class="paydoc-copy" @click="copy">
            {{ feedback === '已复制' ? feedback : '复制代码' }}
          </button>
        </div>
        <pre
          ref="block"
          tabindex="0"
          :aria-label="languages[lang] + ' ' + topic.title"
        ><code>{{source}}</code></pre>
      </div>
      <span role="status" class="paydoc-status">{{ feedback }}</span>
      <div v-if="topic.id === 'sign'" class="paydoc-result">
        <strong>预期签名</strong><code>{{ expected }}</code>
        <span>固定时间戳和示例密钥仅用于离线核对，不会发起请求。</span>
      </div>
      <p v-else class="paydoc-note">
        {{ runtime }}。X-Time 为 Unix 秒，允许偏差 300 秒。X-Nonce 为 16 字节安全随机数的 32
        位小写十六进制表示。每次重试重新生成时间戳和随机数，正文只序列化一次。
      </p>
    </div>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue';
import { example, expected } from './paymentExamples.mjs';
const props = defineProps({ star: Boolean });
const topics = [
  { id: 'sign', title: '签名计算' },
  { id: 'create', title: '创建订单' },
  { id: 'query', title: '查询订单' },
  { id: 'notify', title: '通知验签' },
];
const languages = { node: 'Node.js', php: 'PHP', python: 'Python' };
const index = ref(0),
  lang = ref('node'),
  feedback = ref(''),
  block = ref();
const topic = computed(() => topics[index.value]);
const source = computed(() => example(lang.value, topic.value.id, props.star));
const runtime = computed(
  () =>
    ({
      node: 'Node.js 20+，使用 .mjs 文件',
      php: 'PHP 8，发送请求需 cURL 扩展',
      python: topic.value.id === 'notify' ? 'Python 3 + Flask' : 'Python 3 + requests',
    })[lang.value],
);
function navigate(e) {
  const i = { ArrowLeft: (index.value + 3) % 4, ArrowRight: (index.value + 1) % 4, Home: 0, End: 3 }[e.key];
  if (i === undefined) return;
  e.preventDefault();
  index.value = i;
  e.currentTarget.children[i].focus();
}
watch(source, () => {
  feedback.value = '';
  block.value?.scrollTo(0, 0);
});
async function copy() {
  const value = source.value;
  try {
    await navigator.clipboard.writeText(value);
    if (value === source.value) feedback.value = '已复制';
  } catch {
    if (value !== source.value) return;
    const range = document.createRange();
    range.selectNodeContents(block.value);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.value = '代码已选中，请手动复制';
  }
}
</script>
<style scoped>
.paydoc-guide,
[role='tabpanel'] {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.paydoc-guide {
  font-size: 14px;
  line-height: 1.6;
  color: var(--text);
  overflow-wrap: anywhere;
}
nav,
.paydoc-toolbar,
.paydoc-toolbar div,
.paydoc-rule {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
nav {
  border-bottom: 1px solid var(--line);
  gap: 16px;
}
button {
  color: inherit;
  background: transparent;
  font: inherit;
  border: 0;
  padding: 7px 10px;
  cursor: pointer;
  border-radius: 6px;
}
button:focus-visible,
pre:focus-visible {
  outline: 2px solid #609fff;
  outline-offset: -2px;
}
nav button {
  padding: 9px 4px;
  border-radius: 0;
  border-bottom: 2px solid transparent;
}
[aria-selected='true'] {
  font-weight: 600;
  color: var(--primary);
  border-color: currentColor;
}
p {
  margin: 0;
}
.paydoc-note,
.paydoc-result span {
  font-size: 13px;
  color: var(--muted);
}
.paydoc-rule,
.paydoc-result {
  background: var(--primary-soft);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
}
.paydoc-rule strong {
  color: var(--primary);
  margin-right: 6px;
}
.paydoc-snippet {
  background: #121e33;
  color: #e3ecff;
  border-radius: 12px;
  overflow: hidden;
}
.paydoc-toolbar {
  background: #192940;
  padding: 8px 12px;
  justify-content: space-between;
  border-bottom: 1px solid #31425e;
  font-size: 13px;
}
.paydoc-toolbar button:hover,
[aria-pressed='true'] {
  background: #314665;
  color: #fff;
}
.paydoc-copy {
  border: 1px solid #51637f;
}
pre,
code {
  font:
    13px/1.65 Consolas,
    monospace;
}
pre {
  margin: 0;
  max-height: min(38dvh, 350px);
  padding: 14px 18px;
  white-space: pre;
  overflow: auto;
  tab-size: 2;
}
.paydoc-result {
  display: grid;
  gap: 4px;
}
.paydoc-result code {
  word-break: break-all;
}
.paydoc-status:empty {
  display: none;
}
.paydoc-status {
  color: var(--primary);
}
@media (max-width: 540px) {
  nav {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4px;
  }
  .paydoc-toolbar {
    padding: 6px;
    gap: 4px;
  }
  .paydoc-toolbar div {
    gap: 0;
  }
  .paydoc-toolbar button {
    padding: 8px 6px;
  }
  pre {
    padding: 10px;
    font-size: 12px;
  }
}
</style>
