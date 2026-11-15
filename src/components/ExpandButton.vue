<script setup lang="ts">
/** 時間軸區塊的「放大／縮小」切換鈕 */
defineProps<{ expanded: boolean; label: string }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="ghost icon"
    :aria-pressed="expanded"
    :aria-label="expanded ? `縮小${label}` : `放大${label}`"
    :title="expanded ? '縮小（Esc）' : '放大'"
    @click="$emit('toggle')"
  >
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        :d="
          expanded
            ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4'
            : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4'
        "
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>
</template>
