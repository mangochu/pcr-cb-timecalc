<script setup lang="ts">
import { computed } from 'vue'
import { nameLang } from '../composables/useSettings'
import { choiceName, type PendingChoice } from '../lib/detectTeam'
import { displayName, getUnit, sortByPosition, TEAM_SIZE, type TeamMember } from '../lib/units'
import UnitIcon from './UnitIcon.vue'

/**
 * pending：只寫名字、分不出版本的角色，等使用者選
 * auto：隊伍是從時間軸自動帶入的
 */
const props = defineProps<{ team: TeamMember[]; pending: PendingChoice[]; auto?: boolean }>()
defineEmits<{ edit: [] }>()

const nameOf = (id: number) => {
  const unit = getUnit(id)
  return unit ? displayName(unit, nameLang.value) : '未知角色'
}

// 跟遊戲畫面一樣左邊是後排、右邊是前排，前排固定對齊最右邊。
// 待選版本的站位還不知道，跟空位一起放左邊
const sorted = computed(() => sortByPosition(props.team))
const empty = computed(() => Math.max(0, TEAM_SIZE - props.team.length - props.pending.length))

const summary = computed(() => {
  if (!props.team.length && !props.pending.length) return '還沒設定隊伍，點一下選角色'
  const parts = [`隊伍：${sorted.value.map((m) => nameOf(m.id)).join('、')}（左邊後排、右邊前排）`]
  if (props.pending.length) parts.push(`${props.pending.map((p) => choiceName(p, nameLang.value)).join('、')}還沒選版本`)
  if (props.auto) parts.push('從時間軸自動帶入')
  return `${parts.join('，')}，點一下編輯`
})
</script>

<template>
  <button type="button" class="team-bar" :aria-label="summary" :title="summary" @click="$emit('edit')">
    <span class="team-bar-label" aria-hidden="true">
      <span>隊伍</span>
      <span v-if="pending.length" class="team-bar-hint pending">{{ pending.length }} 隻待選版本</span>
      <span v-else-if="auto" class="team-bar-hint auto">從時間軸帶入</span>
      <span v-else class="team-bar-hint">後排 → 前排</span>
    </span>
    <span class="team-slots" aria-hidden="true">
      <span v-for="i in empty" :key="`empty-${i}`" class="team-slot empty">
        <span class="unit-icon placeholder">+</span>
        <span class="team-slot-name">&nbsp;</span>
      </span>
      <span v-for="p in pending" :key="`pending-${p.candidates.join()}`" class="team-slot pending">
        <span class="unit-icon placeholder">?</span>
        <span class="team-slot-name" :title="choiceName(p, nameLang)">{{ choiceName(p, nameLang) }}</span>
      </span>
      <span v-for="m in sorted" :key="m.id" class="team-slot">
        <UnitIcon :id="m.id" :star6="m.star6" />
        <span class="team-slot-name" :title="nameOf(m.id)">{{ nameOf(m.id) }}</span>
      </span>
    </span>
  </button>
</template>
