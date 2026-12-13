<script setup lang="ts">
import { computed } from 'vue'
import { nameLang, star6ByDefault } from '../composables/useSettings'
import { displayName, ELEMENTS, getUnit, iconUrl } from '../lib/units'
import ElementIcon from './ElementIcon.vue'

// star6 沒給（undefined）就照設定；要用執行期宣告寫 default，不然布林 prop 沒給會被轉成 false
const props = defineProps({
  id: { type: Number, required: true },
  star6: { type: Boolean, default: undefined },
})

const unit = computed(() => getUnit(props.id))
const src = computed(() => (unit.value ? iconUrl(unit.value, props.star6 ?? star6ByDefault.value) : null))
// 不認得的角色（分享來的隊伍比這裡的資料新）或還沒有頭像：顯示名字的第一個字
const label = computed(() => (unit.value ? displayName(unit.value, nameLang.value) : '?'))
// 右下角標屬性：只寫名字的角色要靠屬性分辨版本
const element = computed(() => (unit.value?.element ? ELEMENTS[unit.value.element] : undefined))
</script>

<template>
  <span class="unit-icon-wrap">
    <img v-if="src" class="unit-icon" :src="src" :alt="label" loading="lazy" decoding="async" width="96" height="96" />
    <span v-else class="unit-icon placeholder" role="img" :aria-label="label">{{ label.slice(0, 1) }}</span>
    <span
      v-if="element && unit?.element"
      class="element-badge"
      role="img"
      :title="`${element.name}屬性`"
      :aria-label="`${element.name}屬性`"
    >
      <ElementIcon :element="unit.element" />
    </span>
  </span>
</template>
