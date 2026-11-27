<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { closeOnBackdrop } from '../lib/dialog'
import {
  displayName,
  getUnit,
  searchUnits,
  sortByPosition,
  TEAM_SIZE,
  UNITS,
  type TeamMember,
  type Unit,
} from '../lib/units'
import UnitIcon from './UnitIcon.vue'

/** 選了就直接改，不用再按確定 */
const team = defineModel<TeamMember[]>('team', { required: true })
/** 時間軸裡出現的角色，列在最上面方便加入 */
const props = defineProps<{ suggested?: TeamMember[] }>()
const suggestedUnits = computed(() =>
  (props.suggested ?? []).map((m) => getUnit(m.id)).filter((u): u is Unit => u !== undefined),
)

const dialog = ref<HTMLDialogElement>()
const searchInput = ref<HTMLInputElement>()
const query = ref('')

// 角色清單跟遊戲的「位置」排序一樣，前排的在前面
const sortedUnits = [...UNITS].sort((a, b) => a.range - b.range || a.id - b.id)
const results = computed(() => searchUnits(query.value, sortedUnits))
const full = computed(() => team.value.length >= TEAM_SIZE)
const selected = computed(() => new Set(team.value.map((m) => m.id)))
const slots = computed(() => {
  const sorted = sortByPosition(team.value)
  return [...Array<null>(TEAM_SIZE - sorted.length).fill(null), ...sorted]
})

defineExpose({
  async open() {
    query.value = ''
    dialog.value?.showModal()
    await nextTick()
    // 手機上自動聚焦會跳出鍵盤擋住角色清單，只在有滑鼠的裝置自動聚焦
    if (matchMedia('(pointer: fine)').matches) searchInput.value?.focus()
  },
})

function toggle(unit: Unit) {
  if (selected.value.has(unit.id)) remove(unit.id)
  else if (!full.value) team.value = [...team.value, { id: unit.id }]
}

function remove(id: number) {
  team.value = team.value.filter((m) => m.id !== id)
}

function toggleStar6(id: number) {
  team.value = team.value.map((m) => (m.id === id ? (m.star6 ? { id } : { id, star6: true }) : m))
}

/** 搜尋框按 Enter：選排第一的角色（名稱完全相符的會排第一），清空搜尋好打下一隻 */
function pickFirst() {
  const first = results.value[0]
  if (!first || (full.value && !selected.value.has(first.id))) return
  toggle(first)
  query.value = ''
}

const nameOf = (id: number) => {
  const unit = getUnit(id)
  return unit ? displayName(unit) : '未知角色'
}
</script>

<template>
  <dialog ref="dialog" class="dialog wide team-dialog" aria-labelledby="team-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="team-title">選擇隊伍（{{ team.length }}/{{ TEAM_SIZE }}）</h2>
        <button type="button" class="ghost icon" aria-label="關閉" title="關閉" @click="dialog?.close()">✕</button>
      </div>

      <div class="team-current">
        <p class="settings-hint">依站位自動排列：左邊後排、右邊前排</p>
        <ul class="team-slots" aria-label="目前隊伍">
          <template v-for="(m, i) in slots" :key="m?.id ?? `empty-${i}`">
            <li v-if="m" class="team-slot">
              <button type="button" class="team-slot-remove" :aria-label="`移除${nameOf(m.id)}`" title="移除" @click="remove(m.id)">
                <UnitIcon :id="m.id" :star6="m.star6" />
                <span class="team-slot-x" aria-hidden="true">✕</span>
              </button>
              <span class="team-slot-name">{{ nameOf(m.id) }}</span>
              <button
                v-if="getUnit(m.id)?.icons.includes(6)"
                type="button"
                class="star6-toggle"
                :aria-pressed="!!m.star6"
                :aria-label="`${nameOf(m.id)}顯示 6 星頭像`"
                @click="toggleStar6(m.id)"
              >
                6★
              </button>
            </li>
            <li v-else class="team-slot empty" aria-label="空位">
              <span class="unit-icon placeholder">+</span>
            </li>
          </template>
        </ul>
      </div>

      <section v-if="suggestedUnits.length" class="team-suggested" aria-labelledby="team-suggested-title">
        <h3 id="team-suggested-title" class="settings-hint">時間軸裡的角色</h3>
        <ul class="unit-grid unit-row">
          <li v-for="unit in suggestedUnits" :key="unit.id">
            <button
              type="button"
              class="unit-option"
              :aria-pressed="selected.has(unit.id)"
              :disabled="full && !selected.has(unit.id)"
              :title="unit.tw ? `${unit.tw}（${unit.jp}）` : unit.jp"
              @click="toggle(unit)"
            >
              <UnitIcon :id="unit.id" />
              <span class="unit-option-name">{{ displayName(unit) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <input
        ref="searchInput"
        v-model="query"
        class="text-input"
        type="search"
        placeholder="搜尋角色（日文、假名、中文名都可以）"
        aria-label="搜尋角色"
        enterkeyhint="done"
        @keydown.enter.prevent="pickFirst"
      />

      <ul class="unit-grid" aria-label="角色清單">
        <li v-for="unit in results" :key="unit.id">
          <button
            type="button"
            class="unit-option"
            :aria-pressed="selected.has(unit.id)"
            :disabled="full && !selected.has(unit.id)"
            :title="unit.tw ? `${unit.tw}（${unit.jp}）` : unit.jp"
            @click="toggle(unit)"
          >
            <UnitIcon :id="unit.id" />
            <span class="unit-option-name">{{ displayName(unit) }}</span>
          </button>
        </li>
        <li v-if="!results.length" class="muted unit-grid-empty">找不到符合的角色</li>
      </ul>

      <div class="dialog-actions">
        <button type="button" class="ghost" :disabled="!team.length" @click="team = []">清空隊伍</button>
        <button type="button" class="primary" @click="dialog?.close()">完成</button>
      </div>
    </div>
  </dialog>
</template>
