<template>
  <article class="card setup">
    <div class="bar">
      <div v-if="settings">
        <h2>
          微信收款账户
          <span :class="{ ready: info.configured }">{{ info.configured ? '已配置' : '待配置' }}</span>
        </h2>
        <p>小程序 {{ info.appid }} {{ info.mchid ? ' · 商户号 ' + info.mchid : '' }}</p>
      </div>
      <h2 v-else>商户接入</h2>
      <button v-if="settings && info.manage" class="btn" :disabled="busy" @click="open('wechat')">
        微信收款配置
      </button>
      <button v-if="!settings && info.manage" class="btn primary" :disabled="busy" @click="open('add')">
        新增商户
      </button>
    </div>
    <p v-if="settings && info.manage">
      V2 JSAPI · {{ info.v2Ready ? '凭据已配置，可按商户开启' : '待配置密钥和出口 IPv4' }}
    </p>
    <div v-if="!settings && !info.apps?.length" class="guide">
      <h3>接入第一个业务商户</h3>
      <p>先登记业务名称和通知地址，保存两把接口密钥。业务端完成对接后，上架商品并启用收款。</p>
      <p v-if="!info.manage">商户接入和微信收款配置由超级管理员操作。</p>
    </div>
    <div v-if="!settings" class="bar links">
      <button
        v-if="info.manage && !info.apps?.some((a) => a.id === 'xingqiuyun')"
        class="btn"
        :disabled="busy"
        @click="open('star')"
      >
        接入星球云
      </button>
      <button v-if="info.manage" class="btn" @click="openStarPayment($event.currentTarget)">
        星球云原通道
      </button>
      <button class="btn" @click="open('docs')">接入说明</button>
      <button
        v-if="info.manage && info.selected"
        class="btn"
        :disabled="busy || app?.enabled"
        @click="open('rotate')"
      >
        重置商户密钥
      </button>
    </div>
    <p v-if="!settings && info.callback" class="path">当前商户通知地址　{{ info.callback }}</p>
    <dialog
      ref="modal"
      :class="{ documentation: mode === 'docs' }"
      aria-labelledby="setup-title"
      @cancel.prevent="close"
      @close="clear"
    >
      <form autocomplete="off" @submit.prevent="submit">
        <h2 id="setup-title">{{ title }}</h2>
        <template v-if="issued">
          <p role="status">
            密钥仅显示一次。请立即保存到该商户的服务端密钥管理系统，勿放入浏览器代码或小程序。
          </p>
          <label>业务编号<input readonly :value="issued.app" /></label>
          <label
            >请求签名密钥<textarea
              readonly
              rows="2"
              :value="issued.secret"
              @focus="$event.target.select()"
            ></textarea>
          </label>
          <label
            >通知验签密钥<textarea
              readonly
              rows="2"
              :value="issued.notifySecret"
              @focus="$event.target.select()"
            ></textarea>
          </label>
          <label class="inline"><input type="checkbox" v-model="saved" />我已安全保存密钥</label>
        </template>
        <PaymentGuide v-else-if="mode === 'docs'" :star="info.selected === 'xingqiuyun'" />
        <template v-else-if="mode === 'wechat'">
          <div class="summary">
            <strong>当前配置 · v{{ info.version }}</strong>
            <dl>
              <dt>小程序 AppID</dt>
              <dd>{{ info.appid }}</dd>
              <dt>微信商户号</dt>
              <dd>{{ info.preview?.mchid || '未配置' }}</dd>
              <dt>证书序列号</dt>
              <dd>{{ info.preview?.serial || '未配置' }}</dd>
              <dt>支付公钥 ID</dt>
              <dd>{{ info.preview?.platformId || '未配置' }}</dd>
            </dl>
          </div>
          <strong>V2 JSAPI · {{ info.v2Ready ? '已配置' : '待配置' }}</strong>
          <p>所有商户共用此凭据。保存后，在业务商户旁单独开启 V2。</p>
          <label
            >API v2 密钥
            <input
              v-model.trim="form.apiV2"
              type="password"
              autocomplete="new-password"
              :placeholder="info.hasV2Key ? '已配置 · 留空保留原密钥' : '32 位字母或数字'"
              :required="!!form.v2Ip && !info.hasV2Key"
              pattern="[A-Za-z0-9]{32}"
            />
          </label>
          <label
            >支付服务器出口 IPv4
            <input
              v-model.trim="form.v2Ip"
              :required="!!form.apiV2 || !!info.hasV2Key"
              placeholder="例如 192.0.2.10"
              autocomplete="off"
            />
          </label>
          <details :open="!info.configured">
            <summary>
              微信账户与 V3 凭据 · {{ info.configured ? '已配置，展开修改' : '首次接入必填' }}
            </summary>
            <p>V3 凭据用于退款及历史订单。密钥和私钥仅显示状态，留空保留原值。</p>
            <label
              v-for="[key, label] of fields.filter(([key]) => !info.configured || key !== 'mchid')"
              :key="key"
              >{{ label }}
              <textarea
                v-if="key.endsWith('Key')"
                class="pem"
                :required="!info.configured"
                v-model.trim="form[key]"
                rows="3"
                :placeholder="info.preview?.[key] ? '已配置 · 留空保留' : '未配置'"
                spellcheck="false"
              ></textarea>
              <input
                v-else
                :placeholder="
                  info.preview?.[key]
                    ? typeof info.preview[key] === 'string'
                      ? info.preview[key]
                      : '已配置 · 留空保留'
                    : '未配置'
                "
                :type="['apiV3', 'appSecret'].includes(key) ? 'password' : 'text'"
                autocomplete="new-password"
                :required="!info.configured"
                v-model.trim="form[key]"
              />
            </label>
          </details>
        </template>
        <template v-else-if="mode === 'rotate'">
          <p>
            将替换「{{
              app?.name || app?.id
            }}」的两把接口密钥。请先停用收款并处理完在途订单，重置后同步更新业务服务器。
          </p>
        </template>
        <template v-else>
          <p v-if="mode === 'star'">
            <a href="./Duixiao.zip" download>下载星球云 XBoard 插件</a><br />插件密钥变量为
            DUIXIAO_REQUEST_KEY 和 DUIXIAO_NOTIFY_KEY。在星球云安装 Duixiao
            支付插件，填入该支付方式生成的通知地址。上架编号 subscription、业务类型 xboard
            的商品，价格作为单笔上限。原通道继续处理旧订单。
          </p>
          <label>商户名称<input autofocus required maxlength="40" v-model.trim="form.name" /></label>
          <label
            >业务编号<input
              required
              :readonly="mode === 'star'"
              pattern="[a-zA-Z0-9_\-]{1,64}"
              v-model.trim="form.app"
              placeholder="如 courses"
          /></label>
          <label
            >业务通知地址<input
              type="url"
              required
              pattern="https://.+"
              v-model.trim="form.callback"
              :placeholder="
                mode === 'star'
                  ? 'https://xingqiuyun.pro/api/v1/guest/payment/notify/Duixiao/…'
                  : 'https://商户域名/pay/notify'
              "
          /></label>
          <p>
            只填写已核准的公网 HTTPS 接口，不能包含查询参数。新商户默认停用，业务编号和通知地址保存后锁定。
          </p>
        </template>
        <p v-if="problem" role="alert">{{ problem }}</p>
        <div class="bar">
          <button type="button" class="btn" :disabled="busy || (!!issued && !saved)" @click="close">
            {{ issued || mode === 'docs' ? '关闭' : '取消' }}
          </button>
          <button v-if="!issued && mode !== 'docs'" class="btn primary" :disabled="busy">
            {{ mode === 'wechat' ? '保存微信配置' : mode === 'rotate' ? '确认重置' : '创建并生成密钥' }}
          </button>
        </div>
      </form>
    </dialog>
  </article>
</template>
<script setup>
import { ref, computed, nextTick } from 'vue';
import PaymentGuide from './PaymentGuide.vue';
import { openStarPayment } from '../xqmini';
const props = defineProps({ settings: Boolean, info: Object, busy: Boolean, run: Function, error: String });
const fields = [
  ['mchid', '微信商户号'],
  ['serial', '商户 API 证书序列号'],
  ['platformId', '微信支付公钥 ID'],
  ['appSecret', '小程序 AppSecret'],
  ['apiV3', 'API v3 密钥'],
  ['privateKey', '商户私钥 PEM'],
  ['platformKey', '微信支付公钥 PEM'],
];
const modal = ref(),
  form = ref({}),
  mode = ref(''),
  issued = ref(),
  saved = ref(false),
  problem = ref('');
const app = computed(() => props.info.apps?.find((a) => a.id === props.info.selected));
const title = computed(() =>
  issued.value
    ? '保存接口密钥'
    : {
        docs: '业务接入说明',
        wechat: '微信收款配置',
        star: '接入星球云',
        add: '新增商户',
        rotate: '重置商户密钥',
      }[mode.value],
);
let initial;
function clear() {
  form.value = {};
  issued.value = null;
  saved.value = false;
  problem.value = '';
  mode.value = '';
}
async function open(which) {
  clear();
  mode.value = which;
  form.value = which === 'star' ? { name: '星球云', app: 'xingqiuyun' } : {};
  if (which === 'wechat') form.value = { v2Ip: props.info.v2Ip || '' };
  initial = JSON.stringify(form.value);
  await nextTick();
  modal.value.showModal();
}
function close() {
  if (props.busy || (issued.value && !saved.value)) return;
  if (!issued.value && initial !== JSON.stringify(form.value) && !confirm('放弃未保存的配置？')) return;
  modal.value.close();
}
async function submit() {
  if (props.busy || issued.value || mode.value === 'docs') return;
  problem.value = '';
  const action = mode.value === 'star' ? 'add' : mode.value;

  const params = action === 'wechat' ? { wechat: form.value } : form.value;
  const result = await props.run({ action, ...params, offset: 0 });
  if (!result) {
    problem.value = props.error || '保存未确认，请核对输入、配置版本及在途订单。刷新核对后再试。';
    return;
  }
  form.value = {};
  if (result.issued) issued.value = result.issued;
  else modal.value.close();
}
</script>
<style scoped>
.setup {
  padding: 20px;
  margin-top: 16px;
}
.bar,
.inline {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.bar > div {
  margin-right: auto;
}
h2 span {
  font-size: 13px;
  font-weight: 500;
  color: #945300;
  margin-left: 8px;
}
h2 .ready {
  color: #08744b;
}
.links,
.guide {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
p,
code,
pre {
  font-size: 14px;
  line-height: 1.65;
  color: var(--muted);
  overflow-wrap: anywhere;
  margin: 6px 0;
}
pre,
code {
  padding: 10px;
  background: var(--primary-soft);
  border-radius: 8px;
}
dialog {
  border: 0;
  border-radius: 16px;
  margin: auto;
  width: min(560px, 94vw);
  padding: 24px;
  color: var(--text);
  max-height: 90dvh;
}
dialog.documentation {
  width: min(840px, 96vw);
}
.documentation form {
  grid-template-columns: minmax(0, 1fr);
}
@media (max-width: 540px) {
  dialog.documentation {
    padding: 14px;
  }
}
dialog::backdrop {
  background: #10182866;
}
form,
label {
  display: grid;
  min-width: 0;
  gap: 10px;
}
input:not([type='checkbox']),
textarea {
  width: 100%;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
}
.pem {
  -webkit-text-security: disc;
}
form .bar {
  justify-content: flex-end;
  margin-top: 10px;
}
[role='alert'] {
  color: #a5361e;
}
.summary {
  background: var(--primary-soft);
  padding: 14px;
  border-radius: 12px;
  margin-bottom: 6px;
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px 14px;
  font-size: 14px;
  margin: 12px 0 0;
}
dt {
  color: var(--muted);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-family: monospace;
}
details {
  border-top: 1px solid var(--line);
  padding-top: 14px;
  margin-top: 6px;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
details label {
  margin-top: 14px;
}
dialog,
input,
textarea {
  box-sizing: border-box;
}
form {
  grid-template-columns: minmax(0, 1fr);
}
@media (max-width: 540px) {
  dialog {
    padding: 16px;
  }
  dl {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  dd {
    margin-bottom: 5px;
  }
}
</style>
