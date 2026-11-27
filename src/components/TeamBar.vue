<script setup lang="ts">
import { computed } from 'vue'
import { displayName, getUnit, sortByPosition, TEAM_SIZE, type TeamMember } from '../lib/units'
import UnitIcon from './UnitIcon.vue'

/** auto：隊伍是從時間軸自動帶入的 */
const props = defineProps<{ team: TeamMember[]; auto?: boolean }>()
defineEmits<{ edit: [] }>()

// 跟遊戲畫面一樣左邊是後排、右邊是前排；不滿 5 隻時空位補在左邊（後排那側），
// 讓前排固定對齊最右邊
const slots = computed(() => {
  const sorted = sortByPosition(props.team)
  return [...Array<null>(TEAM_SIZE - sorted.length).fill(null), ...sorted]
})

const summary = computed(() =>
  props.team.length
    ? `隊伍：${sortByPosition(props.team)
        .map((m) => (getUnit(m.id) ? displayName(getUnit(m.id)!) : '未知角色'))
        .join('、')}（左邊後排、右邊前排）${props.auto ? '，從時間軸自動帶入' : ''}，點一下編輯`
    : '還沒設定隊伍，點一下選角色',
)
</script>

<template>
  <button type="button" class="team-bar" :aria-label="summary" :title="summary" @click="$emit('edit')">
    <span class="team-bar-label" aria-hidden="true">
      <span>隊伍</span>
      <span v-if="auto" class="team-bar-hint auto">從時間軸帶入</span>
      <span v-else class="team-bar-hint">後排 → 前排</span>
    </span>
    <span class="team-slots" aria-hidden="true">
      <template v-for="(m, i) in slots" :key="m?.id ?? `empty-${i}`">
        <span v-if="m" class="team-slot">
          <UnitIcon :id="m.id" :star6="m.star6" />
          <span class="team-slot-name">{{ getUnit(m.id) ? displayName(getUnit(m.id)!) : '?' }}</span>
        </span>
        <span v-else class="team-slot empty">
          <span class="unit-icon placeholder">+</span>
          <span class="team-slot-name">&nbsp;</span>
        </span>
      </template>
    </span>
  </button>
</template>
