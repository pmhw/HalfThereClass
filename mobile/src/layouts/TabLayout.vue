<template>
  <div
    class="shell"
    @touchstart.passive="onTouchStart"
    @touchmove.passive="onTouchMove"
    @touchend.passive="onTouchEnd"
    @touchcancel.passive="onTouchCancel"
  >
    <router-view v-slot="{ Component }">
      <transition :name="slideName">
        <component :is="Component" :key="route.path" />
      </transition>
    </router-view>
    <TabBar :selected="tab" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TabBar from '../components/TabBar.vue';
import { setSlide, slideName } from '../utils/tab-slide';

const TAB_PATHS = ['/', '/events', '/services', '/schedule', '/my'];
const MIN_DX = 56;
const MAX_DY = 72;

const route = useRoute();
const router = useRouter();
const tab = computed(() => Number(route.meta.tab ?? 0));

let startX = 0;
let startY = 0;
let startAt = 0;
let tracking = false;
let locked = '';

function onTouchStart(e) {
  const t = e.changedTouches?.[0] || e.touches?.[0];
  if (!t) return;
  startX = t.clientX;
  startY = t.clientY;
  startAt = Date.now();
  tracking = true;
  locked = '';
}

function onTouchMove(e) {
  if (!tracking || locked) return;
  const t = e.touches?.[0];
  if (!t) return;
  const dx = t.clientX - startX;
  const dy = t.clientY - startY;
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
  locked = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v';
}

function onTouchCancel() {
  tracking = false;
  locked = '';
}

function onTouchEnd(e) {
  if (!tracking) return;
  tracking = false;
  const wasH = locked === 'h';
  locked = '';
  if (!wasH) return;
  const t = e.changedTouches?.[0] || e.touches?.[0];
  if (!t) return;
  const dx = t.clientX - startX;
  const dy = t.clientY - startY;
  const dt = Math.max(1, Date.now() - startAt);
  const speed = Math.abs(dx) / dt;
  const flick = Math.abs(dx) >= 28 && speed > 0.45;
  if (Math.abs(dx) < MIN_DX && !flick) return;
  if (Math.abs(dx) <= Math.abs(dy) || Math.abs(dy) > MAX_DY) return;
  const current = Number(route.meta.tab ?? 0);
  const next = current + (dx < 0 ? 1 : -1);
  if (next < 0 || next >= TAB_PATHS.length) return;
  setSlide(current, next);
  router.push(TAB_PATHS[next]);
}
</script>

<style scoped>
.shell {
  position: relative;
  min-height: 100vh;
  width: 100%;
  overflow-x: hidden;
}
</style>

<style>
.slide-left-enter-active,
.slide-left-leave-active,
.slide-right-enter-active,
.slide-right-leave-active {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  min-height: 100vh;
  transition:
    transform 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.28s ease;
  will-change: transform, opacity;
  backface-visibility: hidden;
}
.slide-left-enter-active,
.slide-right-enter-active {
  z-index: 2;
}
.slide-left-leave-active,
.slide-right-leave-active {
  z-index: 1;
}
.slide-left-enter-from {
  transform: translate3d(22%, 0, 0);
  opacity: 0.92;
}
.slide-left-leave-to {
  transform: translate3d(-10%, 0, 0);
  opacity: 0.88;
}
.slide-right-enter-from {
  transform: translate3d(-22%, 0, 0);
  opacity: 0.92;
}
.slide-right-leave-to {
  transform: translate3d(10%, 0, 0);
  opacity: 0.88;
}
</style>
