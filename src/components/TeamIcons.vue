<script setup lang="ts">
import { computed } from 'vue'
import { nameLang } from '../composables/useSettings'
import { displayName, getUnit, sortByPosition, type TeamMember } from '../lib/units'
import UnitIcon from './UnitIcon.vue'

/** 一排小頭像：紀錄列表、匯入預覽用，一眼看出是哪一隊 */
const props = defineProps<{ team: TeamMember[] }>()

const sorted = computed(() => sortByPosition(props.team))
const label = computed(
  () => `隊伍：${sorted.value.map((m) => (getUnit(m.id) ? displayName(getUnit(m.id)!, nameLang.value) : '未知角色')).join('、')}`,
)
</script>

<template>
  <span class="team-icons" role="img" :aria-label="label" :title="label">
    <UnitIcon v-for="m in sorted" :id="m.id" :key="m.id" :star6="m.star6" aria-hidden="true" />
  </span>
</template>
