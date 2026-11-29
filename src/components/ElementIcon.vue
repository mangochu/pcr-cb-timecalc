<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ELEMENTS, elementIconUrl } from '../lib/units'

// 屬性圖示；圖載不出來（離線、還沒快取）就改用文字＋屬性顏色。名稱由外層的 aria-label／title 提供
const props = defineProps<{ element: number }>()
const info = computed(() => ELEMENTS[props.element])
const failed = ref(false)
watch(
  () => props.element,
  () => (failed.value = false),
)
</script>

<template>
  <img
    v-if="!failed"
    class="element-icon"
    :src="elementIconUrl(element)"
    alt=""
    width="24"
    height="24"
    decoding="async"
    @error="failed = true"
  />
  <span v-else class="element-text" :style="{ '--element': info?.color }">{{ info?.name }}</span>
</template>
