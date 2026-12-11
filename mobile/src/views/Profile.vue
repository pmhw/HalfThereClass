<template>
  <div class="page safe-bottom">
    <header class="nav">
      <button type="button" class="back" @click="goBack(router, '/my')">‹</button>
      <span>编辑资料</span>
    </header>

    <section class="hero">
      <div class="glow" aria-hidden="true" />
      <label class="avatar-pick">
        <img v-if="avatar" :src="avatar" alt="" />
        <span v-else class="avatar-empty">头像</span>
        <span class="camera" aria-hidden="true" />
        <input type="file" accept="image/*" hidden @change="onAvatar" />
      </label>
      <p class="hero-tip">点击头像更换照片</p>
    </section>

    <form class="card" @submit.prevent="onSave">
      <label class="field">
        <span class="label">昵称</span>
        <input
          v-model="nickname"
          class="input"
          maxlength="30"
          placeholder="填写你的昵称"
        />
      </label>
      <label v-if="certName" class="field">
        <span class="label wide">认证姓名</span>
        <span class="readonly">{{ certName }}</span>
      </label>
      <p class="hint">{{ certName ? '修改昵称不会改动教师认证姓名' : '昵称用于个人展示' }}</p>
      <button class="save" type="submit" :disabled="loading">
        {{ loading ? '保存中…' : '保存资料' }}
      </button>
    </form>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getCert, updateProfile, uploadAvatar } from '../api';
import { showToast } from '../api/request';
import { assetUrl, getUser, setSession } from '../store';
import { goBack, requireLogin } from '../utils/helpers';
import { compressImageFile } from '../utils/image';

const router = useRouter();
const nickname = ref('');
const certName = ref('');
const avatar = ref('');
const avatarFile = ref(null);
const loading = ref(false);

onMounted(() => {
  if (!requireLogin(router)) return;
  const user = getUser() || {};
  nickname.value = user.nickname || '';
  certName.value = user.certRealName || '';
  avatar.value = assetUrl(user.avatar);
  getCert().then((cert) => {
    if (cert?.realName) certName.value = cert.realName;
  }).catch(() => {});
});

async function onAvatar(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const compressed = await compressImageFile(file);
    avatarFile.value = compressed;
    avatar.value = URL.createObjectURL(compressed);
  } catch {
    avatarFile.value = file;
    avatar.value = URL.createObjectURL(file);
  }
}

async function onSave() {
  const name = String(nickname.value || '').trim();
  if (!name || name === '微信用户') {
    showToast('请填写昵称');
    return;
  }
  if (!avatar.value) {
    showToast('请选择头像');
    return;
  }
  loading.value = true;
  try {
    let nextAvatar = avatar.value;
    if (avatarFile.value) {
      const uploaded = await uploadAvatar(avatarFile.value);
      nextAvatar = assetUrl(uploaded.avatar);
    }
    const path = nextAvatar.replace(/^https?:\/\/[^/]+/, '');
    const profile = await updateProfile({ nickname: name, avatar: path });
    const user = { ...(getUser() || {}), ...profile, nickname: name, avatar: nextAvatar, certRealName: profile.certRealName || certName.value };
    setSession(localStorage.getItem('token'), user);
    showToast('保存成功');
    setTimeout(() => goBack(router, '/my'), 800);
  } catch (err) {
    showToast(err.message || '保存失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: calc(16 * var(--r)) calc(28 * var(--r)) calc(48 * var(--r));
  background: linear-gradient(180deg, #e7eefc 0%, #f4f7fb 140px, #f7f8fa 100%);
}

.nav {
  display: flex;
  align-items: center;
  gap: calc(12 * var(--r));
  margin-bottom: calc(8 * var(--r));
  font-size: calc(34 * var(--r));
  font-weight: 700;
  color: #111827;
}

.back {
  width: calc(56 * var(--r));
  height: calc(56 * var(--r));
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.72);
  color: #2563eb;
  font-size: calc(40 * var(--r));
  line-height: 1;
  display: grid;
  place-items: center;
}

.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(18 * var(--r));
  padding: calc(36 * var(--r)) 0 calc(28 * var(--r));
}

.glow {
  position: absolute;
  width: calc(260 * var(--r));
  height: calc(260 * var(--r));
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(circle, rgba(47, 108, 246, 0.18), rgba(47, 108, 246, 0) 70%);
  pointer-events: none;
}

.avatar-pick {
  position: relative;
  width: calc(160 * var(--r));
  height: calc(160 * var(--r));
  border-radius: 50%;
  overflow: visible;
  cursor: pointer;
}

.avatar-pick img,
.avatar-empty {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  display: block;
  object-fit: cover;
  background: #eef4ff;
  box-shadow: 0 calc(14 * var(--r)) calc(32 * var(--r)) rgba(37, 99, 235, 0.18), 0 0 0 4px rgba(255, 255, 255, 0.9);
}

.avatar-empty {
  display: grid;
  place-items: center;
  color: #2563eb;
  font-weight: 700;
}

.camera {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: calc(48 * var(--r));
  height: calc(48 * var(--r));
  border-radius: 50%;
  background: #2563eb;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.35), 0 0 0 3px #fff;
}

.camera::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 14px;
  height: 11px;
  border: 2px solid #fff;
  border-radius: 3px;
  transform: translate(-50%, -40%);
  box-sizing: border-box;
}

.camera::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 28%;
  width: 6px;
  height: 4px;
  border: 2px solid #fff;
  border-bottom: 0;
  border-radius: 3px 3px 0 0;
  transform: translateX(-50%);
  box-sizing: border-box;
}

.hero-tip {
  margin: 0;
  color: #667085;
  font-size: calc(24 * var(--r));
}

.card {
  padding: calc(8 * var(--r)) calc(28 * var(--r)) calc(32 * var(--r));
  background: #fff;
  border-radius: calc(32 * var(--r));
  box-shadow: 0 calc(12 * var(--r)) calc(32 * var(--r)) rgba(17, 24, 39, 0.05);
}

.field {
  display: flex;
  align-items: center;
  gap: calc(18 * var(--r));
  min-height: calc(100 * var(--r));
  border-bottom: 1px solid #eef2f6;
}

.label {
  flex-shrink: 0;
  width: calc(88 * var(--r));
  color: #667085;
  font-size: calc(28 * var(--r));
  font-weight: 600;
}

.label.wide { width: calc(140 * var(--r)); }

.readonly {
  flex: 1;
  color: #98a2b3;
  font-size: calc(30 * var(--r));
  font-weight: 600;
}

.input {
  flex: 1;
  height: calc(100 * var(--r));
  border: 0;
  outline: none;
  background: transparent;
  font-size: calc(30 * var(--r));
  font-weight: 600;
  color: #111827;
}

.hint {
  margin: calc(16 * var(--r)) 0 0;
  color: #98a2b3;
  font-size: calc(22 * var(--r));
  line-height: 1.55;
}

.save {
  width: 100%;
  height: calc(92 * var(--r));
  margin-top: calc(32 * var(--r));
  border: 0;
  border-radius: 999px;
  background: #2563eb;
  color: #fff;
  font-size: calc(30 * var(--r));
  font-weight: 650;
  box-shadow: 0 calc(14 * var(--r)) calc(28 * var(--r)) rgba(37, 99, 235, 0.28);
}

.save:disabled { opacity: 0.7; }
.save:active:not(:disabled) { background: #1d4ed8; }
</style>
