<template>
  <div class="wrap">
    <LoginPanel v-if="!isLogin" slogan="登录后管理认证、收入和调课" @success="refresh" />
    <div v-else class="page">
      <div class="nav">
        <div class="nav-row">
          <span class="nav-title">我的</span>
        </div>
        <span class="nav-sub">学习让未来更有可能</span>
      </div>

      <div class="profile-wrap">
        <div class="profile" @click="goCert">
          <div class="planet" />
          <div class="who">
            <div class="avatar">
              <img v-if="userInfo?.avatar" :src="assetUrl(userInfo.avatar)" alt="" />
              <span v-else>{{ avatarText }}</span>
            </div>
            <div class="info">
              <div class="name-row">
                <span class="name">{{ displayName }}</span>
                <span class="role-tag">{{ roleLabel }}</span>
              </div>
              <div v-if="cert?.status === 'approved' && cert?.contractSigned" class="badge on">
                <img class="badge-ico" :src="ui('ico-safe.png')" alt="" />
                认证教师 · {{ cert.teacherNo }}
              </div>
              <div v-else-if="cert?.contractPending" class="badge">合同审核中</div>
              <div v-else-if="cert?.status === 'approved' && cert?.contractDue" class="badge">需重签本学期合同</div>
              <div v-else-if="cert?.status === 'approved'" class="badge">认证已通过 · 待签合同</div>
              <div v-else-if="cert?.status === 'pending'" class="badge">认证审核中</div>
              <div v-else-if="cert?.status === 'rejected'" class="badge">认证未通过，可重新提交</div>
              <div v-else class="badge">未认证</div>
              <div class="slogan">用教育点亮更多孩子的未来</div>
            </div>
            <span class="chev light">›</span>
          </div>
          <div class="stats">
            <button type="button" class="stat" @click="goIncome">
              <img class="stat-img" :src="ui('ico-award.png')" alt="" />
              <span class="num">{{ summary.total }}</span>
              <span class="stat-label">累计授课(节)</span>
            </button>
            <div class="vline" />
            <button type="button" class="stat" @click="goIncome">
              <img class="stat-img" :src="ui('ico-cal.png')" alt="" />
              <span class="num">{{ summary.month }}</span>
              <span class="stat-label">本月授课(节)</span>
            </button>
            <div class="vline" />
            <div class="stat">
              <img class="stat-img" :src="ui('ico-edu.png')" alt="" />
              <span class="num">{{ summary.ratingText }}</span>
              <span class="stat-label">学生评分</span>
            </div>
          </div>
        </div>
      </div>

      <section class="section">
        <div class="sec-title">账户</div>
        <div class="menu">
          <button type="button" class="item" @click="openBindPhone">
            <span class="ico-wrap green"><img :src="ui('ico-phone.png')" alt="" /></span>
            <span class="item-label">绑定手机号</span>
            <span v-if="!userInfo?.phone" class="need">未绑定</span>
            <span v-else class="phone-val">{{ phoneMasked }}</span>
            <span class="chev">›</span>
          </button>
        </div>
      </section>

      <section class="section">
        <div class="sec-title">常用功能</div>
        <div class="grid">
          <button type="button" class="grid-item" @click="router.push('/schedule')">
            <span class="ico-wrap blue"><img :src="ui('ico-cal.png')" alt="" /></span>
            <span>课表/授课</span>
          </button>
          <button type="button" class="grid-item" @click="router.push('/courses')">
            <span class="ico-wrap orange"><img :src="ui('ico-course.png')" alt="" /></span>
            <span>课程大厅</span>
          </button>
          <button type="button" class="grid-item" @click="goAdjust">
            <span class="ico-wrap cyan"><img :src="ui('ico-swap.png')" alt="" /></span>
            <span>登记调课</span>
          </button>
          <button type="button" class="grid-item" @click="router.push('/profile')">
            <span class="ico-wrap purple"><img :src="ui('ico-edit.png')" alt="" /></span>
            <span>编辑资料</span>
          </button>
        </div>
      </section>

      <section class="section">
        <div class="sec-title">财务与认证</div>
        <div class="grid">
          <button type="button" class="grid-item" @click="goIncome">
            <span class="ico-wrap purple"><img :src="ui('ico-wallet.png')" alt="" /></span>
            <span>累计授课</span>
          </button>
          <button type="button" class="grid-item" @click="goReimburse">
            <span class="ico-wrap orange"><img :src="ui('ico-invoice.png')" alt="" /></span>
            <span>报销单</span>
          </button>
          <button type="button" class="grid-item" @click="goCert">
            <span class="ico-wrap slate"><img :src="ui('ico-safe.png')" alt="" /></span>
            <span>认证资料</span>
          </button>
          <button type="button" class="grid-item" @click="goContract">
            <span class="ico-wrap teal"><img :src="ui('ico-contract.png')" alt="" /></span>
            <span>{{ needSignContract ? (cert?.contractPending ? '合同审核' : '签订合同') : '我的合同' }}</span>
          </button>
        </div>
      </section>

      <div v-if="hasContract" class="menu solo">
        <button type="button" class="item" @click="goContract">
          <span class="ico-wrap teal"><img :src="ui('ico-file.png')" alt="" /></span>
          <span class="item-label">我的合同 / 导出 PDF</span>
          <span class="chev">›</span>
        </button>
      </div>

      <button type="button" class="logout" @click="logout">退出登录</button>
    </div>

    <div v-if="showBind" class="mask" @click.self="closeBindPhone">
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="sheet-head">
          <h3>{{ bindEditing ? '修改手机号' : '绑定手机号' }}</h3>
          <button type="button" class="sheet-close" @click="closeBindPhone">×</button>
        </div>
        <p class="sheet-tip">
          {{
            bindEditing
              ? '可查看并修改完整手机号；修改后需重新获取验证码完成验证。'
              : '绑定后可与小程序端同一账号登录；若手机号已在其他端注册，将自动合并并保留认证资料。'
          }}
        </p>
        <input
          v-model="bindPhone"
          class="field"
          type="tel"
          maxlength="11"
          inputmode="numeric"
          placeholder="手机号"
          @input="onBindPhoneInput"
        />
        <div class="code-row">
          <input
            v-model="bindCode"
            class="field"
            type="text"
            maxlength="6"
            inputmode="numeric"
            placeholder="验证码"
            @input="onBindCodeInput"
          />
          <button class="btn code-btn" type="button" :disabled="sending || cooldown > 0 || bindSame" @click="sendBindCode">
            {{ cooldown > 0 ? `${cooldown}s` : bindSame ? '号码未变更' : sending ? '发送中' : '获取验证码' }}
          </button>
        </div>
        <button class="btn btn-primary btn-block" type="button" :disabled="binding" @click="submitBindPhone">
          {{ binding ? '提交中…' : bindEditing ? '确认修改' : '确认绑定' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { bindPhone as bindPhoneApi, getCert, getTeacherSummary, sendBindPhoneCode } from '../api';
import LoginPanel from '../components/LoginPanel.vue';
import { assetUrl, clearSession, getToken, getUser, isLoggedIn, setSession } from '../store';
import { requireLogin } from '../utils/helpers';

const router = useRouter();
const base = import.meta.env.BASE_URL || '/';
const ui = (name) => `${base}images/ui/${name}`;

const isLogin = ref(isLoggedIn());
const userInfo = ref(getUser());
const cert = ref(null);
const summary = ref({ total: 0, month: 0, ratingText: '—' });
const displayName = computed(() => cert.value?.realName || userInfo.value?.certRealName || userInfo.value?.nickname || '老师');
const avatarText = computed(() => displayName.value.slice(0, 1) || '师');

const roleLabel = computed(() => {
  const role = userInfo.value?.role || 'user';
  if (role === 'teacher' || role === 'admin') return '教师';
  return '学生';
});

const phoneMasked = computed(() => {
  const p = String(userInfo.value?.phone || '');
  if (p.length < 7) return p;
  return `${p.slice(0, 3)}****${p.slice(-4)}`;
});

const needSignContract = computed(() => {
  const c = cert.value;
  return !!(c && c.status === 'approved' && (c.contractDue || c.contractPending || !c.contractSigned));
});

const hasContract = computed(() => {
  const c = cert.value;
  return !!(c && (c.contractSigned || (c.history && c.history.length)));
});

onMounted(refresh);

function refresh() {
  isLogin.value = isLoggedIn();
  userInfo.value = getUser();
  if (isLogin.value) load();
}

async function load() {
  try {
    const [certData, sum] = await Promise.all([
      getCert(),
      getTeacherSummary().catch(() => ({ total: 0, month: 0, rating: null })),
    ]);
    cert.value = certData;
    summary.value = {
      total: sum.total || 0,
      month: sum.month || 0,
      ratingText: sum.rating == null ? '—' : String(sum.rating),
    };
  } catch {
    /* ignore */
  }
}

const showBind = ref(false);
const bindEditing = ref(false);
const boundPhone = ref('');
const bindPhone = ref('');
const bindCode = ref('');
const sending = ref(false);
const binding = ref(false);
const cooldown = ref(0);
const bindSame = computed(() => !!boundPhone.value && bindPhone.value === boundPhone.value);
let cooldownTimer = null;

function clearCooldown() {
  if (cooldownTimer) {
    clearInterval(cooldownTimer);
    cooldownTimer = null;
  }
}

onUnmounted(clearCooldown);

function openBindPhone() {
  if (!requireLogin(router)) return;
  const phone = String(userInfo.value?.phone || '');
  bindEditing.value = !!phone;
  boundPhone.value = phone;
  bindPhone.value = phone;
  bindCode.value = '';
  showBind.value = true;
}

function closeBindPhone() {
  showBind.value = false;
}

function onBindPhoneInput(e) {
  bindPhone.value = String(e.target.value || '').replace(/\D/g, '').slice(0, 11);
}

function onBindCodeInput(e) {
  bindCode.value = String(e.target.value || '').replace(/\D/g, '').slice(0, 6);
}

function startCooldown(seconds = 60) {
  clearCooldown();
  cooldown.value = seconds;
  cooldownTimer = setInterval(() => {
    cooldown.value = Math.max(0, cooldown.value - 1);
    if (cooldown.value <= 0) clearCooldown();
  }, 1000);
}

async function sendBindCode() {
  const phone = bindPhone.value;
  if (bindSame.value) {
    window.alert('与当前绑定手机号相同，无需获取验证码');
    return;
  }
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    window.alert('请输入正确手机号');
    return;
  }
  sending.value = true;
  try {
    const res = await sendBindPhoneCode(phone);
    startCooldown((res && res.cooldown) || 60);
    window.alert('验证码已发送');
  } catch (err) {
    window.alert((err && err.message) || '发送失败');
  } finally {
    sending.value = false;
  }
}

async function submitBindPhone() {
  const phone = bindPhone.value;
  const code = bindCode.value;
  if (bindSame.value) {
    window.alert('请先修改为新手机号');
    return;
  }
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    window.alert('请输入正确手机号');
    return;
  }
  if (!code || code.length < 4) {
    window.alert('请输入验证码');
    return;
  }
  binding.value = true;
  try {
    const res = await bindPhoneApi(phone, code);
    const user = res.user || {};
    const next = { ...(getUser() || {}), ...user, avatar: assetUrl(user.avatar) };
    setSession(res.token || getToken(), next);
    userInfo.value = next;
    showBind.value = false;
    bindCode.value = '';
    window.alert(bindEditing.value ? '修改成功' : '绑定成功');
    load();
  } catch (err) {
    window.alert((err && err.message) || '操作失败');
  } finally {
    binding.value = false;
  }
}

function goCert() {
  if (!requireLogin(router)) return;
  router.push('/certify');
}

function goContract() {
  if (!requireLogin(router)) return;
  router.push('/contract');
}

function goIncome() {
  if (!requireLogin(router)) return;
  router.push('/income');
}

function goReimburse() {
  if (!requireLogin(router)) return;
  router.push('/reimburse');
}

function goAdjust() {
  if (!requireLogin(router)) return;
  router.push('/adjust');
}

function logout() {
  clearSession();
  isLogin.value = false;
  userInfo.value = null;
  cert.value = null;
}
</script>

<style scoped>
.wrap { min-height: 100vh; background: #f7f8fa; }
.page {
  position: relative;
  min-height: 100vh;
  box-sizing: border-box;
  padding: calc(24 * var(--r)) calc(28 * var(--r)) calc(180 * var(--r));
  background: linear-gradient(180deg, #dbe7fb 0%, #eef3fb 140px, #f5f7fb 260px, #f7f8fa 100%);
  overflow: hidden;
}
.page::before {
  content: '';
  position: absolute;
  right: -20px;
  top: 40px;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.9), rgba(147, 197, 253, 0.28) 55%, transparent 72%);
  pointer-events: none;
}
.nav { position: relative; z-index: 1; }
.nav-row { display: flex; align-items: center; min-height: 36px; }
.nav-title { font-size: calc(48 * var(--r)); font-weight: 700; color: #1e3a8a; line-height: 1; }
.nav-sub { display: block; margin-top: 8px; color: #94a3b8; font-size: calc(24 * var(--r)); }

.profile-wrap { position: relative; z-index: 1; margin-top: calc(20 * var(--r)); }
.profile {
  position: relative;
  overflow: hidden;
  padding: calc(28 * var(--r)) calc(24 * var(--r)) calc(20 * var(--r));
  border-radius: calc(36 * var(--r));
  background: linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 42%, #3b82f6 100%);
  box-shadow: 0 10px 24px rgba(37, 99, 235, 0.28);
  cursor: pointer;
}
.planet {
  position: absolute;
  right: -10px;
  top: -16px;
  width: 90px;
  height: 90px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 35% 35%, rgba(255,255,255,0.35), transparent 28%),
    radial-gradient(circle at 60% 55%, rgba(147,197,253,0.35), transparent 50%);
  pointer-events: none;
}
.who { position: relative; z-index: 1; display: flex; align-items: center; gap: calc(18 * var(--r)); margin-bottom: calc(24 * var(--r)); }
.avatar {
  width: calc(112 * var(--r));
  height: calc(112 * var(--r));
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.22);
  color: #fff;
  font-size: calc(44 * var(--r));
  font-weight: 700;
  display: grid;
  place-items: center;
  border: 2px solid rgba(255, 255, 255, 0.35);
  box-sizing: border-box;
}
.avatar img { width: 100%; height: 100%; object-fit: cover; }
.info { flex: 1; min-width: 0; }
.name-row { display: flex; align-items: center; gap: calc(12 * var(--r)); }
.name { font-size: calc(36 * var(--r)); font-weight: 700; color: #fff; }
.role-tag {
  height: calc(36 * var(--r));
  padding: 0 calc(12 * var(--r));
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
  font-size: calc(20 * var(--r));
  line-height: calc(36 * var(--r));
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: calc(10 * var(--r));
  height: calc(40 * var(--r));
  padding: 0 calc(14 * var(--r));
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.9);
  font-size: calc(22 * var(--r));
}
.badge.on { background: rgba(255, 255, 255, 0.22); color: #fff; }
.badge-ico { width: 12px; height: 12px; }
.slogan { margin-top: calc(12 * var(--r)); color: rgba(255, 255, 255, 0.72); font-size: calc(22 * var(--r)); }
.chev { color: #d0d5dd; font-size: calc(36 * var(--r)); flex-shrink: 0; }
.chev.light { color: rgba(255, 255, 255, 0.55); }

.stats {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: stretch;
  padding: calc(20 * var(--r)) calc(8 * var(--r));
  background: #fff;
  border-radius: calc(24 * var(--r));
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.06);
}
.stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  border: 0;
  background: transparent;
  padding: 0;
}
.stat-img { width: calc(44 * var(--r)); height: calc(44 * var(--r)); margin-bottom: 6px; }
.num { color: #111827; font-size: calc(36 * var(--r)); font-weight: 700; line-height: 1.2; }
.stat-label { margin-top: 4px; color: #98a2b3; font-size: calc(20 * var(--r)); }
.vline { width: 1px; margin: 4px 0; background: #eef2f6; }

.section { position: relative; z-index: 1; margin-top: calc(28 * var(--r)); }
.sec-title {
  margin: 0 calc(8 * var(--r)) calc(14 * var(--r));
  color: #667085;
  font-size: calc(24 * var(--r));
  font-weight: 600;
}
.menu {
  background: #fff;
  border-radius: calc(28 * var(--r));
  padding: calc(4 * var(--r)) calc(8 * var(--r));
  box-shadow: 0 6px 16px rgba(17, 24, 39, 0.04);
}
.menu.solo { margin-top: calc(20 * var(--r)); }
.item {
  display: flex;
  align-items: center;
  gap: calc(18 * var(--r));
  width: 100%;
  padding: calc(24 * var(--r)) calc(16 * var(--r));
  font-size: calc(30 * var(--r));
  color: #111827;
  text-align: left;
  background: transparent;
}
.item-label { flex: 1; min-width: 0; }
.need { margin-left: auto; margin-right: 8px; color: #b45309; font-size: calc(24 * var(--r)); }
.phone-val { margin-left: auto; margin-right: 8px; color: #667085; font-size: calc(24 * var(--r)); }

.grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: calc(8 * var(--r));
  padding: calc(20 * var(--r)) calc(8 * var(--r)) calc(16 * var(--r));
  background: #fff;
  border-radius: calc(28 * var(--r));
  box-shadow: 0 6px 16px rgba(17, 24, 39, 0.04);
}
.grid-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(12 * var(--r));
  padding: calc(8 * var(--r)) calc(4 * var(--r)) calc(12 * var(--r));
  font-size: calc(22 * var(--r));
  color: #344054;
  text-align: center;
  line-height: 1.3;
  background: transparent;
}
.ico-wrap {
  width: calc(80 * var(--r));
  height: calc(80 * var(--r));
  border-radius: calc(24 * var(--r));
  display: grid;
  place-items: center;
}
.ico-wrap img { width: calc(48 * var(--r)); height: calc(48 * var(--r)); }
.ico-wrap.green { background: #ecfdf5; }
.ico-wrap.blue { background: #eef4ff; }
.ico-wrap.orange { background: #fff7ed; }
.ico-wrap.purple { background: #f5f3ff; }
.ico-wrap.cyan { background: #ecfeff; }
.ico-wrap.teal { background: #f0fdfa; }
.ico-wrap.slate { background: #f3f5f8; }

.logout {
  display: block;
  width: 100%;
  margin-top: calc(28 * var(--r));
  height: calc(96 * var(--r));
  border-radius: calc(28 * var(--r));
  background: #fff;
  color: #667085;
  font-size: calc(30 * var(--r));
  box-shadow: 0 6px 16px rgba(17, 24, 39, 0.04);
}

.mask {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sheet {
  width: 100%;
  max-width: 520px;
  box-sizing: border-box;
  padding: calc(28 * var(--r)) calc(28 * var(--r)) calc(40 * var(--r));
  border-radius: calc(32 * var(--r)) calc(32 * var(--r)) 0 0;
  background: #fff;
}
.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: calc(12 * var(--r));
}
.sheet-head h3 {
  margin: 0;
  font-size: calc(34 * var(--r));
  font-weight: 700;
  color: #111827;
}
.sheet-close {
  border: 0;
  background: transparent;
  color: #98a2b3;
  font-size: calc(44 * var(--r));
  line-height: 1;
  padding: 0 8px;
}
.sheet-tip {
  margin: 0 0 calc(20 * var(--r));
  color: #667085;
  font-size: calc(24 * var(--r));
  line-height: 1.5;
}
.field {
  width: 100%;
  box-sizing: border-box;
  height: calc(88 * var(--r));
  margin-bottom: calc(16 * var(--r));
  padding: 0 calc(24 * var(--r));
  border: 1px solid #e4e7ec;
  border-radius: calc(20 * var(--r));
  background: #f9fafb;
  font-size: calc(30 * var(--r));
  color: #111827;
}
.code-row {
  display: flex;
  gap: calc(16 * var(--r));
  margin-bottom: calc(24 * var(--r));
}
.code-row .field {
  flex: 1;
  margin-bottom: 0;
}
.btn {
  border: 0;
  border-radius: calc(20 * var(--r));
  font-size: calc(28 * var(--r));
}
.code-btn {
  flex-shrink: 0;
  min-width: calc(200 * var(--r));
  height: calc(88 * var(--r));
  padding: 0 calc(20 * var(--r));
  background: #eff4ff;
  color: #1d4ed8;
}
.code-btn:disabled {
  opacity: 0.55;
}
.btn-primary {
  height: calc(96 * var(--r));
  background: #1d4ed8;
  color: #fff;
  font-weight: 600;
}
.btn-block { width: 100%; }
.btn-primary:disabled { opacity: 0.6; }
</style>
