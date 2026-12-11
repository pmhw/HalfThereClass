<template>
  <span class="ui-icon" :style="boxStyle" v-html="svg" aria-hidden="true" />
</template>

<script setup>
import { computed } from 'vue';
import { ICONS } from '../assets/icons/icons.js';

const props = defineProps({
  name: String,
  size: { type: [Number, String], default: 18 },
});

/** 合集缺图时的唯一回退；已有的彩色图标一律原名一比一，不再错位映射 */
const ALIAS = {
  eye: 'search',
};

const boxStyle = computed(() => {
  const n = Number(props.size) || 18;
  return { width: `${n}px`, height: `${n}px`, fontSize: `${n}px` };
});

const svg = computed(() => {
  const key = ALIAS[props.name] || props.name;
  const body = ICONS[key] || ICONS.help || '';
  return `<svg viewBox="0 0 1024 1024" width="1em" height="1em" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
});
</script>

<style scoped>
.ui-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  line-height: 0;
  vertical-align: -0.15em;
  overflow: hidden;
}
.ui-icon :deep(svg) {
  display: block;
  width: 1em;
  height: 1em;
  overflow: hidden;
}
/* 仅 chevron / collapse 等用 currentColor 的线稿跟随父级色 */
.ui-icon :deep(path[fill='currentColor']) {
  fill: currentColor;
}
</style>
