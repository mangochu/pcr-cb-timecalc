<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useStorage } from './composables/useStorage'
import { defaultTitle, useHistory, type HistoryEntry } from './composables/useHistory'
import { convertTimeline, formatTime, parseTime, FULL_TIME } from './lib/timeline'
import OcrPanel from './components/OcrPanel.vue'
import HistoryPanel from './components/HistoryPanel.vue'
import ExportDialog from './components/ExportDialog.vue'
import ImportDialog from './components/ImportDialog.vue'
import ShareImageDialog from './components/ShareImageDialog.vue'
import type { SharedEntry } from './lib/share'
import HighlightedTimeline from './components/HighlightedTimeline.vue'
import ExpandButton from './components/ExpandButton.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import UpdatePrompt from './components/UpdatePrompt.vue'
import TeamBar from './components/TeamBar.vue'
import TeamPicker from './components/TeamPicker.vue'
import { encodeTeam, NAME_LANGS, type TeamMember } from './lib/units'
import { convertNames, detectTeam, type DetectedTeam, type PendingChoice } from './lib/detectTeam'
import { useSettings } from './composables/useSettings'
import { buildReport, sendReport } from './lib/nameReport'
import type { OcrPanelState } from './ocr/protocol'

type MobileView = 'input' | 'output' | 'both'
const MOBILE_VIEWS: { value: MobileView; label: string }[] = [
  { value: 'input', label: '編輯時間軸' },
  { value: 'output', label: '換算結果' },
  { value: 'both', label: '比對' },
]
const SLIDER_TICKS = [1, 30, 60, 90]

const remainingText = useStorage('remaining', '1:30')
const input = useStorage('draft', '')
const team = useStorage<TeamMember[]>('team', [])
/** 目前的隊伍是從時間軸自動帶入的（還沒手動改過），隊伍列會標示出來 */
const teamAuto = useStorage('teamAuto', false)
/** 時間軸只寫名字、分不出是哪個版本的角色，等使用者在選角視窗選 */
const teamPending = useStorage<PendingChoice[]>('teamPending', [])
const teamPicker = ref<InstanceType<typeof TeamPicker>>()

// 時間軸裡出現的角色
const detected = computed(() => detectTeam(input.value))

function setTeam(next: TeamMember[]) {
  team.value = next
  teamAuto.value = false
}

function setPending(next: PendingChoice[]) {
  teamPending.value = next
  teamAuto.value = false
}

function applyDetected(result: DetectedTeam) {
  team.value = result.team
  teamPending.value = result.pending
  teamAuto.value = result.team.length + result.pending.length > 0
}

// 時間軸裡出現的角色變了（貼上、辨識、載入新的時間軸）就自動帶入：
// - 隊伍是空的，或是之前自動帶入、還沒手動改過的：換成新的（換了時間軸，隊伍跟著換）
// - 使用者手動改過的隊伍不動，改在選角視窗裡列出來讓使用者自己加
// 只看「出現的角色有沒有變」，所以手動清空隊伍後不會馬上又被填回去
watch(
  () => JSON.stringify(detected.value),
  () => {
    const empty = !team.value.length && !teamPending.value.length
    if (empty || teamAuto.value) applyDetected(detected.value)
  },
  { immediate: true },
)

// 清空時間軸（按清空或全部刪掉）時隊伍也清空，手動改過的也一樣；
// 只在「有內容 → 空白」的那一刻清，重新整理頁面不會把單獨挑好的隊伍清掉
watch(
  () => !input.value.trim(),
  (blank, wasBlank) => {
    if (blank && !wasBlank) {
      applyDetected({ team: [], pending: [], guesses: [], choices: [], unknown: [] })
      loadedEntryId.value = null
    }
  },
)
const { theme, fontSize, colorTime, colorOps, star6ByDefault, reportNames, nameLang } = useSettings()
const settingsDialog = ref<InstanceType<typeof SettingsDialog>>()
// 手機版第一次打開從換算結果開始，之後記住上次的選擇
const mobileView = useStorage<MobileView>('mobileView', 'output')
const history = useHistory()
const historyEntries = history.entries
const toast = ref('')
const saveDialog = ref<HTMLDialogElement>()
const saveTitleInput = ref<HTMLInputElement>()
const saveTitle = ref('')
/**
 * 目前的時間軸是從哪一筆紀錄來的（載入或存過），存紀錄時可以覆蓋那一筆。
 * 換成另一份時間軸（清空、辨識結果取代、全選貼上）就不算了
 */
const loadedEntryId = useStorage<string | null>('loadedEntry', null)
const loadedEntry = computed(() => history.get(loadedEntryId.value))
/** 編輯中的紀錄有沒有沒存的修改（時間軸、秒數、隊伍） */
const loadedEntryChanged = computed(() => {
  const e = loadedEntry.value
  if (!e) return false
  const teamKey = (t: TeamMember[] | undefined) => (t?.length ? encodeTeam(t).join() : '')
  return e.input !== input.value || e.remaining !== remaining.value || teamKey(e.team) !== teamKey(team.value)
})
const ocrPanel = ref<InstanceType<typeof OcrPanel>>()
const ocrState = ref<OcrPanelState>('idle')
const inputBox = ref<HTMLTextAreaElement>()

// 還沒有時間軸、也沒在辨識圖片：顯示引導（換算結果位置的提示卡＋按鈕光暈）
const showGuide = computed(() => !input.value.trim() && ocrState.value === 'idle')

async function startTyping() {
  if (mobileView.value === 'output') mobileView.value = 'input'
  await nextTick()
  inputBox.value?.focus()
}

// 紀錄：從右邊（按鈕那側）滑出的抽屜
const drawerOpen = ref(false)
const drawerClose = ref<HTMLButtonElement>()

async function openDrawer() {
  drawerOpen.value = true
  await nextTick()
  drawerClose.value?.focus()
}

// 放大中的時間軸區塊（蓋滿整個畫面）
const expanded = ref<'input' | 'output' | null>(null)

function toggleExpand(which: 'input' | 'output') {
  expanded.value = expanded.value === which ? null : which
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (drawerOpen.value) drawerOpen.value = false
  else if (expanded.value) expanded.value = null
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const remaining = computed(() => {
  const sec = parseTime(remainingText.value)
  return sec !== null && sec >= 1 && sec <= FULL_TIME ? sec : null
})

// 剛好 0:00 的軸一律保留（還來得及在最後一刻操作）
const result = computed(() =>
  remaining.value === null ? null : convertTimeline(input.value, { remaining: remaining.value, keepZero: true }),
)

const canSave = computed(() => result.value !== null && input.value.trim() !== '')

// 拉軸跟輸入框共用同一個值
const sliderValue = computed({
  get: () => remaining.value ?? FULL_TIME,
  set: (sec: number) => (remainingText.value = formatTime(sec)),
})

function adjust(delta: number) {
  const base = remaining.value ?? FULL_TIME
  remainingText.value = formatTime(Math.min(FULL_TIME, Math.max(1, base + delta)))
}

function showToast(msg: string) {
  toast.value = msg
  setTimeout(() => (toast.value = ''), 2000)
}

/** 換名換成設定的語言（「角色名稱」） */
const nameLangShort = computed(() => NAME_LANGS.find((l) => l.value === nameLang.value)?.short ?? '')
/**
 * 換名前後的時間軸：換完按鈕變成「復原」，換回原本的寫法。
 * 自己記，不靠瀏覽器的復原：手機沒有 Ctrl+Z；時間軸之後又改了就不能復原了
 */
const nameConversion = ref<{ before: string; after: string } | null>(null)
const canUndoNames = computed(() => nameConversion.value?.after === input.value)

function convertTimelineNames() {
  if (canUndoNames.value) {
    input.value = nameConversion.value!.before
    nameConversion.value = null
    showToast('已復原角色名')
    return
  }
  const { text, count } = convertNames(input.value, nameLang.value)
  if (!count) {
    showToast(`沒有要換成${nameLangShort.value}的角色名`)
    return
  }
  nameConversion.value = { before: input.value, after: text }
  input.value = text
  showToast(`已把 ${count} 個角色名換成${nameLangShort.value}官方名`)
}

function saveToHistory(title?: string, how?: { replaceId?: string; asNew?: boolean }): string | undefined {
  if (!result.value || remaining.value === null || !canSave.value) return
  if (reportNames.value) {
    const report = buildReport(detected.value, team.value)
    if (report) sendReport(report)
  }
  return history.save(
    {
      title,
      remaining: remaining.value,
      input: input.value,
      output: result.value.text,
      ...(team.value.length ? { team: team.value } : {}),
    },
    how,
  )
}

async function copyResult() {
  if (!result.value) return
  try {
    await navigator.clipboard.writeText(result.value.text)
    saveToHistory()
    showToast('已複製，並存入紀錄')
  } catch {
    showToast('複製失敗，請手動選取換算結果的文字')
  }
}

async function openSaveDialog() {
  if (!canSave.value) return
  saveTitle.value = loadedEntry.value?.title ?? history.findTitle(input.value) ?? defaultTitle(input.value)
  saveDialog.value?.showModal()
  await nextTick()
  saveTitleInput.value?.select()
}

/**
 * 有載入的紀錄時：overwrite 覆蓋那一筆，否則另存新的一筆（內容一樣也新增）。
 * 沒有載入的紀錄：一般儲存，同一份軸＋同秒數已經存過就更新那筆
 */
function confirmSave(overwrite: boolean) {
  const title = saveTitle.value.trim() || defaultTitle(input.value)
  const loaded = loadedEntry.value
  const id = saveToHistory(title, loaded ? (overwrite ? { replaceId: loaded.id } : { asNew: true }) : {})
  if (id) loadedEntryId.value = id
  saveDialog.value?.close()
  showToast(loaded && overwrite ? '已覆蓋紀錄' : '已存入紀錄')
}

const exportDialog = ref<InstanceType<typeof ExportDialog>>()
const importDialog = ref<InstanceType<typeof ImportDialog>>()
const shareImageDialog = ref<InstanceType<typeof ShareImageDialog>>()

function openShareImage() {
  if (!input.value.trim()) return
  shareImageDialog.value?.open(loadedEntry.value?.title ?? history.findTitle(input.value) ?? defaultTitle(input.value))
}

function onImport(items: SharedEntry[]) {
  const { added, skipped } = history.importEntries(items)
  showToast(skipped ? `已匯入 ${added} 筆，略過 ${skipped} 筆已存在的紀錄` : `已匯入 ${added} 筆紀錄`)
}

function loadEntry(entry: HistoryEntry) {
  input.value = entry.input
  loadedEntryId.value = entry.id
  remainingText.value = formatTime(entry.remaining)
  // 舊紀錄沒有隊伍：從時間軸帶入，不要留著上一份時間軸的隊伍造成誤會
  if (entry.team?.length) {
    setTeam(entry.team)
    teamPending.value = []
  } else applyDetected(detectTeam(entry.input))
  drawerOpen.value = false
  showToast('已載入紀錄')
}

/**
 * 整份時間軸換成另一份（辨識結果取代、全選貼上）：隊伍改用新時間軸的角色，手動改過的也一樣。
 * 只是在原本的時間軸上修改、附加，才保留手動改過的隊伍
 */
function replaceTimeline(text: string) {
  input.value = text
  applyDetected(detectTeam(text))
  loadedEntryId.value = null
}

/** 輸入框是空的或整個選起來時貼上，就是換了一份時間軸 */
function onInputPaste(event: ClipboardEvent) {
  const box = event.target as HTMLTextAreaElement
  const replacesAll = !box.value.trim() || (box.selectionStart === 0 && box.selectionEnd === box.value.length)
  if (!replacesAll) return
  // 等 v-model 更新完再帶入
  setTimeout(() => {
    applyDetected(detectTeam(input.value))
    loadedEntryId.value = null
  })
}

function onOcrText(text: string, mode: 'replace' | 'append') {
  if (mode === 'append' && input.value.trim()) input.value = `${input.value.trimEnd()}\n${text}`
  else replaceTimeline(text)
  showToast(mode === 'append' ? '已把辨識結果附加到完整時間軸' : '已用辨識結果取代完整時間軸')
}
</script>

<template>
  <aside class="drawer" :class="{ open: drawerOpen }" aria-label="紀錄" :inert="!drawerOpen ? true : undefined">
    <HistoryPanel
      v-model:entries="historyEntries"
      :current-id="loadedEntryId"
      @load="loadEntry"
      @remove="history.remove"
      @clear="history.clear"
      @export="exportDialog?.open()"
      @import="importDialog?.open()"
    >
      <template #actions>
        <button
          ref="drawerClose"
          type="button"
          class="ghost icon"
          aria-label="關閉紀錄"
          title="關閉"
          @click="drawerOpen = false"
        >
          <!-- |-> 收合圖示（往右收回），跟紀錄的刪除 ✕ 區分 -->
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="M5 8h8.5M10 4.5L13.5 8 10 11.5M2.5 3v10"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </template>
    </HistoryPanel>
  </aside>
  <div v-if="drawerOpen" class="drawer-backdrop" aria-hidden="true" @click="drawerOpen = false" />

  <main>
    <!-- 手機版這一塊剛好佔滿一個畫面，編輯框吃掉剩下的高度；圖片辨識是對話框，不佔版面 -->
    <div class="screen">
      <header class="site-header">
        <hgroup class="site-title">
          <h1>戰隊戰出刀工具</h1>
          <p class="site-subtitle">公主連結 補償刀秒數計算</p>
        </hgroup>
        <span class="header-actions">
          <button
            type="button"
            class="header-button"
            :class="{ attention: ocrState === 'pending', 'hint-pulse': showGuide }"
            title="從截圖辨識時間軸（也可以直接 Ctrl+V 貼上截圖）"
            @click="ocrPanel?.open(true)"
          >
            <span v-if="ocrState === 'recognizing' || ocrState === 'recognizing-auto'" class="spinner" aria-hidden="true" />
            <!-- 圖片圖示：外框、太陽、山 -->
            <svg v-else viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" />
                <circle cx="5.5" cy="6.25" r="1.25" />
                <path d="M2 11.5l3.5-3 2.5 2 2.5-2.5 3.5 3.5" />
              </g>
            </svg>
            <span class="header-label">圖片辨識</span>
          </button>
          <button
            type="button"
            class="header-button"
            :disabled="!input.trim()"
            :title="input.trim() ? '把隊伍和時間軸整理成一張圖片' : '先放入時間軸才能分享'"
            @click="openShareImage"
          >
            <!-- 分享圖示（Lucide share-2，ISC 授權） -->
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98" />
              </g>
            </svg>
            <span class="header-label">分享隊伍</span>
          </button>
          <button type="button" class="header-button" title="設定" @click="settingsDialog?.open()">
            <!-- 齒輪圖示（Lucide settings，ISC 授權） -->
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path
                  d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
                />
                <circle cx="12" cy="12" r="3" />
              </g>
            </svg>
            <span class="header-label">設定</span>
          </button>
          <button type="button" class="header-button" :aria-expanded="drawerOpen" title="紀錄" @click="openDrawer">
            <!-- 歷程圖示：逆時針箭頭繞著時鐘 -->
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.6 9.5A5.75 5.75 0 1 0 3.6 4.2" />
                <path d="M3.4 1.6v2.8h2.8" />
                <path d="M8 5v3.2l2.2 1.4" />
              </g>
            </svg>
            <span class="header-label">紀錄</span>
            <span v-if="historyEntries.length" class="badge">{{ historyEntries.length }}</span>
          </button>
        </span>
      </header>

      <section class="controls" aria-label="換算設定">
        <label class="field">
          <span class="field-label">補償刀秒數</span>
          <span class="stepper">
            <button type="button" @click="adjust(-1)" aria-label="減 1 秒">−</button>
            <input
              v-model="remainingText"
              class="time-input"
              :class="{ invalid: remaining === null }"
              inputmode="numeric"
              placeholder="0:59"
              aria-describedby="offset-hint"
            />
            <button type="button" @click="adjust(1)" aria-label="加 1 秒">＋</button>
          </span>
        </label>
        <div class="slider-field">
          <input
            v-model.number="sliderValue"
            type="range"
            class="time-slider"
            min="1"
            :max="FULL_TIME"
            step="1"
            aria-label="補償刀秒數拉軸"
            :aria-valuetext="formatTime(sliderValue)"
          />
          <span class="slider-scale" aria-hidden="true">
            <span v-for="sec in SLIDER_TICKS" :key="sec" :style="{ left: `${((sec - 1) / (FULL_TIME - 1)) * 100}%` }">
              {{ formatTime(sec) }}
            </span>
          </span>
        </div>
        <p id="offset-hint" class="offset-hint" :class="{ error: remaining === null }">
          <template v-if="result">
            <span class="nowrap">扣除 <strong>{{ result.offset }}</strong> 秒・</span><span class="nowrap"
              >保留 {{ result.kept }} 個時間點・</span
            ><span class="nowrap">刪除 {{ result.dropped }} 個</span>
          </template>
          <template v-else>請輸入 0:01 ～ 1:30 之間的時間（例如 0:59 或 59）</template>
        </p>
      </section>

      <TeamBar :team="team" :pending="teamPending" :auto="teamAuto" @edit="teamPicker?.open()" />

      <div v-if="ocrState !== 'idle'" class="ocr-banner" role="status">
        <span class="ocr-banner-text">
          <template v-if="ocrState === 'pending'">截圖辨識結果<strong>尚未套用</strong>到完整時間軸</template>
          <template v-else>
            <span class="spinner" aria-hidden="true" />
            截圖辨識中…{{ ocrState === 'recognizing-auto' ? '完成後會自動套用到完整時間軸' : '完成後記得套用到完整時間軸' }}
          </template>
        </span>
        <span class="actions">
          <button type="button" class="ghost" @click="ocrPanel?.open()">查看辨識結果</button>
          <button v-if="ocrState === 'pending'" type="button" class="ghost" title="不要這次的辨識結果" @click="ocrPanel?.clear()">
            清除
          </button>
          <button v-if="ocrState === 'pending'" type="button" class="primary" @click="ocrPanel?.apply('replace')">
            取代完整時間軸
          </button>
        </span>
      </div>

      <div class="view-toggle segmented" role="group" aria-label="切換顯示">
        <button
          v-for="v in MOBILE_VIEWS"
          :key="v.value"
          type="button"
          :aria-pressed="mobileView === v.value"
          :class="{ 'hint-pulse': showGuide && v.value === 'input' && mobileView === 'output' }"
          @click="mobileView = v.value"
        >
          {{ v.label }}
        </button>
      </div>

      <section class="editors" :data-view="mobileView">
        <div class="editor editor-input" :class="{ expanded: expanded === 'input' }">
          <div class="editor-head">
            <h2>完整時間軸（1:30）</h2>
            <button
              v-if="loadedEntry"
              type="button"
              class="current-record"
              :title="`編輯中的紀錄：${loadedEntry.title}${loadedEntryChanged ? '（有還沒存的修改）' : ''}，點一下打開紀錄`"
              @click="openDrawer"
            >
              <span class="current-record-title">{{ loadedEntry.title }}</span>
              <span v-if="loadedEntryChanged" class="current-record-dirty">未儲存</span>
            </button>
            <span class="actions">
              <button
                type="button"
                class="ghost"
                :disabled="!input"
                :title="
                  canUndoNames
                    ? '換回換名前的寫法'
                    : `把時間軸裡的角色名（含暱稱）換成${nameLangShort}官方名；語言在設定的「角色名稱」改`
                "
                @click="convertTimelineNames"
              >
                {{ canUndoNames ? '復原角色名' : `換成${nameLangShort}名` }}
              </button>
              <button type="button" class="ghost" :disabled="!input" @click="input = ''">清空</button>
              <!-- 手機版只看「編輯時間軸」時，換算結果那邊的存紀錄看不到，這裡也放一個；有沒存的修改時改成主要按鈕 -->
              <button
                type="button"
                class="input-save"
                :class="loadedEntryChanged ? 'primary' : 'ghost'"
                :disabled="!canSave"
                @click="openSaveDialog"
              >
                存紀錄
              </button>
              <ExpandButton :expanded="expanded === 'input'" label="完整時間軸" @toggle="toggleExpand('input')" />
            </span>
          </div>
          <textarea ref="inputBox" v-model="input" spellcheck="false" @paste="onInputPaste" placeholder="1:30 OOXOO auto off&#10;1:18 涅妃>OOOOO&#10;>眞穗>OOXOO&#10;…" />
        </div>
        <div class="editor editor-output" :class="{ expanded: expanded === 'output' }">
          <div class="editor-head">
            <h2>換算結果<template v-if="remaining !== null">（{{ formatTime(remaining) }}）</template></h2>
            <span class="actions">
              <button type="button" class="ghost" :disabled="!canSave" @click="openSaveDialog">存紀錄</button>
              <button type="button" class="primary" :disabled="!canSave" @click="copyResult">複製</button>
              <ExpandButton :expanded="expanded === 'output'" label="換算結果" @toggle="toggleExpand('output')" />
            </span>
          </div>
          <!-- 還沒有時間軸：告訴使用者從哪裡開始 -->
          <div v-if="showGuide" class="timeline-view empty-guide">
            <p class="empty-guide-title">還沒有時間軸</p>
            <p class="muted">先把完整 1:30 的時間軸放進來，換算結果會顯示在這裡</p>
            <div class="empty-guide-actions">
              <button type="button" class="primary" @click="ocrPanel?.open(true)">
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" />
                    <circle cx="5.5" cy="6.25" r="1.25" />
                    <path d="M2 11.5l3.5-3 2.5 2 2.5-2.5 3.5 3.5" />
                  </g>
                </svg>
                從截圖辨識
              </button>
              <button type="button" @click="startTyping">
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path
                    d="M10.5 2.5l3 3L6 13H3v-3z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linejoin="round"
                  />
                </svg>
                貼上／輸入時間軸
              </button>
            </div>
            <p class="muted fine-pointer-only">也可以直接按 <kbd>Ctrl</kbd>+<kbd>V</kbd> 貼上截圖</p>
          </div>
          <HighlightedTimeline v-else :text="result?.text ?? ''" :color-time="colorTime" :color-ops="colorOps" />
        </div>
      </section>
    </div>

    <OcrPanel ref="ocrPanel" v-model:state="ocrState" @text="onOcrText" />
  </main>

  <UpdatePrompt />

  <TeamPicker
    ref="teamPicker"
    :team="team"
    :pending="teamPending"
    :suggested="detected.team"
    :guesses="detected.guesses"
    :choices="detected.choices"
    @update:team="setTeam"
    @update:pending="setPending"
  />

  <SettingsDialog
    ref="settingsDialog"
    v-model:theme="theme"
    v-model:font-size="fontSize"
    v-model:color-time="colorTime"
    v-model:color-ops="colorOps"
    v-model:star6-by-default="star6ByDefault"
    v-model:report-names="reportNames"
    v-model:name-lang="nameLang"
  />
  <ExportDialog ref="exportDialog" :entries="historyEntries" @toast="showToast" />
  <ShareImageDialog
    ref="shareImageDialog"
    :input="input"
    :result="result?.text ?? null"
    :remaining="remaining"
    :team="team"
    :pending-count="teamPending.length"
    :star6-by-default="star6ByDefault"
    :name-lang="nameLang"
    :color-time="colorTime"
    :color-ops="colorOps"
    @toast="showToast"
  />
  <ImportDialog ref="importDialog" :count="historyEntries.length" :has="history.has" @import="onImport" />

  <dialog ref="saveDialog" class="dialog" aria-labelledby="save-dialog-title">
    <form @submit.prevent="confirmSave(!!loadedEntry)">
      <h2 id="save-dialog-title">存入紀錄</h2>
      <label class="field">
        <span class="field-label">標題</span>
        <input ref="saveTitleInput" v-model="saveTitle" class="text-input" placeholder="例如：五王 狂暴 涅妃真穗" />
      </label>
      <p v-if="loadedEntry" class="settings-hint">目前編輯的是紀錄「{{ loadedEntry.title }}」</p>
      <div class="dialog-actions">
        <button type="button" class="ghost" @click="saveDialog?.close()">取消</button>
        <template v-if="loadedEntry">
          <button type="button" class="ghost" @click="confirmSave(false)">另存新紀錄</button>
          <button type="submit" class="primary">覆蓋原紀錄</button>
        </template>
        <button v-else type="submit" class="primary">儲存</button>
      </div>
    </form>
  </dialog>

  <div class="toast" role="status" aria-live="polite" :class="{ show: toast }">{{ toast }}</div>
</template>
