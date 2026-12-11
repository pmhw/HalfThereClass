import { ref } from 'vue';

export const slideName = ref('');

export function setSlide(from, to) {
  if (to === from) {
    slideName.value = '';
    return;
  }
  slideName.value = to > from ? 'slide-left' : 'slide-right';
}
