<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { nameLang, star6ByDefault } from '../composables/useSettings'
import { closeOnBackdrop } from '../lib/dialog'
import { answersPending, choiceName, type PendingChoice, type SoundGuess } from '../lib/detectTeam'
import {
  ATTACK_TYPES,
  displayName,
  ELEMENTS,
  getUnit,
  mainElement,
  otherNames,
  POSITIONS,
  positionOf,
  ROLES,
  roleIconUrl,
  searchUnits,
  sortByPosition,
  TEAM_SIZE,
  UNITS,
  type Position,
  type TeamMember,
  type Unit,
} from '../lib/units'
import ElementIcon from './ElementIcon.vue'
import UnitIcon from './UnitIcon.vue'

/** 選了就直接改，不用再按確定 */
const team = defineModel<TeamMember[]>('team', { required: true })
/** 只寫名字、分不出版本的角色：在這裡選版本 */
const pending = defineModel<PendingChoice[]>('pending', { required: true })
/** 時間軸裡出現的角色，列在最上面方便加入 */
const props = defineProps<{ suggested?: TeamMember[]; guesses?: SoundGuess[]; choices?: PendingChoice[] }>()
const suggestedUnits = computed(() =>
  (props.suggested ?? []).map((m) => getUnit(m.id)).filter((u): u is Unit => u !== undefined),
)

const dialog = ref<HTMLDialogElement>()
const searchInput = ref<HTMLInputElement>()
const query = ref('')

// 角色清單跟遊戲的「位置」排序一樣，前排的在前面
const sortedUnits = [...UNITS].sort((a, b) => a.range - b.range || a.id - b.id)

// 篩選：屬性、前中後衛、物理／魔法、職階，可以跟搜尋一起用；關掉視窗再打開會保留，方便連續選同屬性的角色
const elementFilter = ref<number | null>(null)
const positionFilter = ref<Position | null>(null)
const attackFilter = ref<number | null>(null)
const roleFilter = ref<number | null>(null)
const ELEMENT_OPTIONS = Object.entries(ELEMENTS).map(([value, e]) => ({ value: Number(value), ...e }))
const ATTACK_OPTIONS = Object.entries(ATTACK_TYPES).map(([value, label]) => ({ value: Number(value), label }))
const ROLE_OPTIONS = Object.entries(ROLES).map(([value, label]) => ({ value: Number(value), label, icon: roleIconUrl(Number(value)) }))
const filteredUnits = computed(() =>
  sortedUnits.filter(
    (u) =>
      (elementFilter.value === null || u.element === elementFilter.value) &&
      (positionFilter.value === null || positionOf(u) === positionFilter.value) &&
      (attackFilter.value === null || u.attackType === attackFilter.value) &&
      (roleFilter.value === null || u.role === roleFilter.value),
  ),
)
const filtering = computed(
  () =>
    elementFilter.value !== null ||
    positionFilter.value !== null ||
    attackFilter.value !== null ||
    roleFilter.value !== null,
)
const results = computed(() => searchUnits(query.value, filteredUnits.value))
// 搜尋到的角色被篩選擋掉幾隻：自動篩了主屬性時，搜別的屬性的角色才不會以為找不到
const hiddenMatches = computed(() =>
  query.value.trim() && filtering.value ? searchUnits(query.value, sortedUnits).length - results.value.length : 0,
)

function clearFilters() {
  elementFilter.value = null
  positionFilter.value = null
  attackFilter.value = null
  roleFilter.value = null
}
// 待選版本的角色也佔一個位置
const used = computed(() => team.value.length + pending.value.length)
const full = computed(() => used.value >= TEAM_SIZE)
const selected = computed(() => new Set(team.value.map((m) => m.id)))
const sorted = computed(() => sortByPosition(team.value))
const empty = computed(() => Math.max(0, TEAM_SIZE - used.value))
const pendingOptions = computed(() =>
  pending.value.map((p) => ({ ...p, units: p.candidates.map(getUnit).filter((u): u is Unit => u !== undefined) })),
)

// 第一次打開才渲染內容：角色清單有幾百個按鈕和圖示，放在首頁一開始就渲染會拖慢載入（Lighthouse 的 TBT／DOM 大小）
const rendered = ref(false)

defineExpose({
  async open() {
    rendered.value = true
    query.value = ''
    // 隊伍已經有主屬性就先篩那個屬性（隊伍通常同屬性居多）；同票或空隊伍就保留上次的篩選
    const main = mainElement(team.value)
    if (main !== undefined && used.value < TEAM_SIZE) elementFilter.value = main
    dialog.value?.showModal()
    await nextTick()
    // 手機上自動聚焦會跳出鍵盤擋住角色清單，只在有滑鼠的裝置自動聚焦
    if (matchMedia('(pointer: fine)').matches) searchInput.value?.focus()
  },
})

function toggle(unit: Unit) {
  if (selected.value.has(unit.id)) remove(unit.id)
  else if (resolvesPending(unit.id)) choose(unit.id)
  else if (!full.value) team.value = [...team.value, { id: unit.id }]
}

const answers = (id: number, p: PendingChoice) => {
  const unit = getUnit(id)
  return unit ? answersPending(unit, p) : p.candidates.includes(id)
}
const resolvesPending = (id: number) => pending.value.some((p) => answers(id, p))

/** 選定待選角色的版本（從版本列或清單選都算）：加進隊伍、拿掉待選 */
function choose(id: number) {
  pending.value = pending.value.filter((p) => !answers(id, p))
  if (!selected.value.has(id)) team.value = [...team.value, { id }]
}

function dropPending(choice: PendingChoice) {
  pending.value = pending.value.filter((p) => p !== choice)
}

function clearAll() {
  team.value = []
  pending.value = []
}

/**
 * 移除隊伍裡的角色。如果它是時間軸裡只寫名字的角色（選錯版本、自動選的不對），
 * 把「選是哪個版本」放回來，不用自己再搜尋
 */
function remove(id: number) {
  // 用算好的新隊伍判斷：v-model 要等父層更新完，team.value 才會是新的
  const next = team.value.filter((m) => m.id !== id)
  team.value = next
  const choice = props.choices?.find((c) => c.candidates.includes(id))
  if (!choice) return
  const alreadyPending = pending.value.some((p) => p.candidates.join() === choice.candidates.join())
  const stillAnswered = next.some((m) => choice.candidates.includes(m.id))
  if (!alreadyPending && !stillAnswered) pending.value = [...pending.value, choice]
}

/** 目前顯示的是不是 6 星：個別切換過的照個別，沒切換過照設定 */
const shows6 = (m: TeamMember) => m.star6 ?? star6ByDefault.value

function toggleStar6(id: number) {
  // 切換成跟目前顯示相反的星級；切回跟設定一樣時拿掉個別設定，之後改設定也會跟著變
  team.value = team.value.map((m) => {
    if (m.id !== id) return m
    const next = !shows6(m)
    return next === star6ByDefault.value ? { id } : { id, star6: next }
  })
}

/** 搜尋框按 Enter：選排第一的角色（名稱完全相符的會排第一），清空搜尋好打下一隻 */
function pickFirst() {
  const first = results.value[0]
  if (!first || (full.value && !selected.value.has(first.id) && !resolvesPending(first.id))) return
  toggle(first)
  query.value = ''
}

const nameOf = (id: number) => {
  const unit = getUnit(id)
  return unit ? displayName(unit, nameLang.value) : '未知角色'
}
</script>

<template>
  <dialog ref="dialog" class="dialog wide team-dialog" aria-labelledby="team-title" @click="closeOnBackdrop">
    <div v-if="rendered" class="dialog-body">
      <div class="panel-head">
        <h2 id="team-title">選擇隊伍（{{ used }}/{{ TEAM_SIZE }}）</h2>
        <button type="button" class="ghost icon" aria-label="關閉" title="關閉" @click="dialog?.close()">✕</button>
      </div>

      <div class="team-current">
        <p class="settings-hint">依站位自動排列：左邊後排、右邊前排</p>
        <ul class="team-slots" aria-label="目前隊伍">
          <li v-for="i in empty" :key="`empty-${i}`" class="team-slot empty" aria-label="空位">
            <span class="unit-icon placeholder">+</span>
          </li>
          <li v-for="p in pending" :key="`pending-${p.candidates.join()}`" class="team-slot pending">
            <button type="button" class="team-slot-remove" :aria-label="`移除${choiceName(p, nameLang)}`" title="移除" @click="dropPending(p)">
              <span class="unit-icon placeholder">?</span>
              <span class="team-slot-x" aria-hidden="true">✕</span>
            </button>
            <span class="team-slot-name" :title="choiceName(p, nameLang)">{{ choiceName(p, nameLang) }}</span>
          </li>
          <template v-for="m in sorted" :key="m.id">
            <li class="team-slot">
              <button type="button" class="team-slot-remove" :aria-label="`移除${nameOf(m.id)}`" title="移除" @click="remove(m.id)">
                <UnitIcon :id="m.id" :star6="m.star6" />
                <span class="team-slot-x" aria-hidden="true">✕</span>
              </button>
              <span class="team-slot-name" :title="nameOf(m.id)">{{ nameOf(m.id) }}</span>
              <button
                v-if="getUnit(m.id)?.icons.includes(6)"
                type="button"
                class="star6-toggle"
                :aria-pressed="shows6(m)"
                :aria-label="`${nameOf(m.id)}顯示 6 星頭像`"
                @click="toggleStar6(m.id)"
              >
                6★
              </button>
            </li>
          </template>
        </ul>
      </div>

      <p v-if="guesses?.length" class="sound-guess">
        依讀音推測：
        <span v-for="g in guesses" :key="g.written" class="sound-guess-item">
          「{{ g.written }}」→「{{ g.name }}」
        </span>
        <span class="sound-guess-note">認錯的話在下面改掉就好</span>
      </p>

      <section
        v-for="p in pendingOptions"
        :key="`choose-${p.candidates.join()}`"
        class="team-suggested team-choose"
        :aria-label="`選擇${choiceName(p, nameLang)}的版本`"
      >
        <h3 class="settings-hint">時間軸只寫「{{ choiceName(p, nameLang) }}」，選是哪個版本：</h3>
        <ul class="unit-grid unit-row">
          <li v-for="unit in p.units" :key="unit.id">
            <button type="button" class="unit-option" :title="otherNames(unit, nameLang)" @click="choose(unit.id)">
              <UnitIcon :id="unit.id" />
              <span class="unit-option-name">{{ displayName(unit, nameLang) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="suggestedUnits.length" class="team-suggested" aria-labelledby="team-suggested-title">
        <h3 id="team-suggested-title" class="settings-hint">時間軸裡的角色</h3>
        <ul class="unit-grid unit-row">
          <li v-for="unit in suggestedUnits" :key="unit.id">
            <button
              type="button"
              class="unit-option"
              :aria-pressed="selected.has(unit.id)"
              :disabled="full && !selected.has(unit.id) && !resolvesPending(unit.id)"
              :title="otherNames(unit, nameLang)"
              @click="toggle(unit)"
            >
              <UnitIcon :id="unit.id" />
              <span class="unit-option-name">{{ displayName(unit, nameLang) }}</span>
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

      <div class="unit-filters">
        <div class="segmented filter-group" role="group" aria-label="依屬性篩選">
          <button type="button" :aria-pressed="elementFilter === null" @click="elementFilter = null">全部</button>
          <button
            v-for="e in ELEMENT_OPTIONS"
            :key="e.value"
            type="button"
            class="icon-button"
            :title="e.name"
            :aria-label="`${e.name}屬性`"
            :aria-pressed="elementFilter === e.value"
            @click="elementFilter = elementFilter === e.value ? null : e.value"
          >
            <ElementIcon :element="e.value" />
          </button>
        </div>
        <div class="segmented filter-group" role="group" aria-label="依位置篩選">
          <button type="button" :aria-pressed="positionFilter === null" @click="positionFilter = null">全部</button>
          <button
            v-for="p in POSITIONS"
            :key="p.value"
            type="button"
            :aria-pressed="positionFilter === p.value"
            @click="positionFilter = positionFilter === p.value ? null : p.value"
          >
            {{ p.label }}
          </button>
        </div>
        <div class="segmented filter-group attack-filter" role="group" aria-label="依物理、魔法篩選">
          <button type="button" :aria-pressed="attackFilter === null" @click="attackFilter = null">全部</button>
          <button
            v-for="a in ATTACK_OPTIONS"
            :key="a.value"
            type="button"
            :aria-pressed="attackFilter === a.value"
            @click="attackFilter = attackFilter === a.value ? null : a.value"
          >
            {{ a.label }}
          </button>
        </div>
        <div class="segmented filter-group role-filter" role="group" aria-label="依職階篩選">
          <button type="button" :aria-pressed="roleFilter === null" @click="roleFilter = null">全部</button>
          <button
            v-for="r in ROLE_OPTIONS"
            :key="r.value"
            type="button"
            class="icon-button"
            :title="r.label"
            :aria-label="r.label"
            :aria-pressed="roleFilter === r.value"
            @click="roleFilter = roleFilter === r.value ? null : r.value"
          >
            <img :src="r.icon" alt="" width="24" height="24" />
          </button>
        </div>
      </div>

      <p v-if="hiddenMatches" class="filter-hint" role="status">
        還有 {{ hiddenMatches }} 隻符合「{{ query.trim() }}」，但不在目前的篩選裡
        <button type="button" class="ghost" @click="clearFilters">清除篩選</button>
      </p>

      <ul class="unit-grid" aria-label="角色清單">
        <li v-for="unit in results" :key="unit.id">
          <button
            type="button"
            class="unit-option"
            :aria-pressed="selected.has(unit.id)"
            :disabled="full && !selected.has(unit.id) && !resolvesPending(unit.id)"
            :title="otherNames(unit, nameLang)"
            @click="toggle(unit)"
          >
            <UnitIcon :id="unit.id" />
            <span class="unit-option-name">{{ displayName(unit, nameLang) }}</span>
          </button>
        </li>
        <li v-if="!results.length" class="muted unit-grid-empty">
          找不到符合的角色
          <button v-if="filtering && !hiddenMatches" type="button" class="ghost" @click="clearFilters">清除篩選</button>
        </li>
      </ul>

      <div class="dialog-actions">
        <button type="button" class="ghost" :disabled="!used" @click="clearAll">清空隊伍</button>
        <button type="button" class="primary" @click="dialog?.close()">完成</button>
      </div>
    </div>
  </dialog>
</template>
