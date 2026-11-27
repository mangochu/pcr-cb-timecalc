<script setup lang="ts">
import { computed } from 'vue'
import { displayName, getUnit, iconUrl } from '../lib/units'

const props = defineProps<{ id: number; star6?: boolean }>()

const unit = computed(() => getUnit(props.id))
const src = computed(() => (unit.value ? iconUrl(unit.value, props.star6) : null))
// 不認得的角色（分享來的隊伍比這裡的資料新）或還沒有頭像：顯示名字的第一個字
const label = computed(() => (unit.value ? displayName(unit.value) : '?'))
</script>

<template>
  <img v-if="src" class="unit-icon" :src="src" :alt="label" loading="lazy" decoding="async" width="96" height="96" />
  <span v-else class="unit-icon placeholder" role="img" :aria-label="label">{{ label.slice(0, 1) }}</span>
</template>
