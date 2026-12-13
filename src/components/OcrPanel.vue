<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useOcr } from '../ocr/useOcr'
import { MODEL_TIERS, type ModelTier, type OcrPanelState } from '../ocr/protocol'
import { findSuspiciousLines, normalizeOcrText } from '../lib/ocrNormalize'
import { buildText, excludedIndexes, type OcrItem, type Region } from '../lib/ocrRegions'
import { useStorage } from '../composables/useStorage'
import OcrPreview from './OcrPreview.vue'

/** 一張截圖：原圖尺寸、辨識到的文字框、手動點過的文字框 */
interface Shot {
  src: string
  width: number
  height: number
  items: OcrItem[]
  toggled: Set<number>
}

const emit = defineEmits<{ text: [text: string, mode: 'replace' | 'append'] }>()
/** 讓上層顯示「尚未套用」的提醒 */
const state = defineModel<OcrPanelState>('state', { default: 'idle' })

const { status, recognize } = useOcr()
const tier = useStorage<ModelTier>('ocrTier', 'small')
const normalize = useStorage('ocrNormalize', true)
const autoApply = useStorage('ocrAutoApply', false)
/** 剔除範圍套用到這次所有截圖；預設換新截圖就清掉，勾選沿用才保留到下次 */
const regions = useStorage<Region[]>('ocrKeptRegions', [])
const rememberRegions = useStorage('ocrKeepRegions', false)
// 舊版預設會沿用剔除範圍，清掉留在瀏覽器裡的舊設定，大家都從「不沿用」開始
try {
  localStorage.removeItem('pcr-cb-timecalc:ocrExcludeRegions')
  localStorage.removeItem('pcr-cb-timecalc:ocrRememberRegions')
} catch {
  // 忽略（無痕模式等）
}
const shots = ref<Shot[]>([])
/** 觸控裝置上，開啟後在圖上拖曳才是框選（平常拖曳是捲動） */
const drawMode = ref(false)
const editedText = ref<string | null>(null)
/** 最後一次套用到完整時間軸的內容，跟目前結果不同就代表還沒套用 */
const appliedText = ref<string | null>(null)
const error = ref('')
const progress = ref({ done: 0, total: 0 })
const dragging = ref(false)
const fileInput = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()

/** 打開辨識對話框；還沒有結果時直接跳出選檔 */
function open(pickFile = false) {
  if (!dialog.value?.open) dialog.value?.showModal()
  if (pickFile && !shots.value.length) fileInput.value?.click()
}

const excludedSets = computed(() =>
  shots.value.map((s) => excludedIndexes(s.items, s.width, s.height, regions.value, s.toggled)),
)
const rawText = computed(() =>
  shots.value
    .map((s, i) => buildText(s.items, excludedSets.value[i]))
    .filter((t) => t !== '')
    .join('\n'),
)
const hasItems = computed(() => shots.value.some((s) => s.items.length))
const hasExclusions = computed(() => regions.value.length > 0 || shots.value.some((s) => s.toggled.size > 0))
// 辨識結果或剔除範圍變了就重新產生文字（手動修改會被蓋掉）
watch(rawText, () => (editedText.value = null))

function toggle(shot: Shot, index: number) {
  if (!shot.toggled.delete(index)) shot.toggled.add(index)
}

function clearExclusions() {
  regions.value = []
  shots.value.forEach((s) => s.toggled.clear())
}

const busy = computed(() => progress.value.total > 0 && progress.value.done < progress.value.total)
const text = computed({
  get: () => editedText.value ?? (normalize.value ? normalizeOcrText(rawText.value) : rawText.value),
  set: (v: string) => (editedText.value = v),
})
const suspicious = computed(() => findSuspiciousLines(text.value))
const pending = computed(() => text.value.trim() !== '' && text.value !== appliedText.value)

watchEffect(() => {
  if (busy.value) state.value = autoApply.value ? 'recognizing-auto' : 'recognizing'
  else state.value = pending.value ? 'pending' : 'idle'
})

function apply(mode: 'replace' | 'append') {
  if (!text.value.trim()) return
  emit('text', text.value, mode)
  appliedText.value = text.value
  dialog.value?.close()
}

/** 不要這次的辨識結果：清掉截圖和文字，「尚未套用」的提醒也跟著消失 */
function clear() {
  if (busy.value) return
  shots.value.forEach((s) => URL.revokeObjectURL(s.src))
  shots.value = []
  editedText.value = null
  appliedText.value = null
  error.value = ''
  progress.value = { done: 0, total: 0 }
}

defineExpose({ apply, open, clear })
const statusText = computed(() => {
  if (!busy.value) return ''
  const n = `（${progress.value.done + 1}/${progress.value.total}）`
  if (status.value === 'loading-model') return `載入辨識模型中，第一次會比較久${n}`
  return `辨識中${n}`
})

async function run(files: File[]) {
  const images = files.filter((f) => f.type.startsWith('image/'))
  if (!images.length || busy.value) return
  open()
  shots.value.forEach((s) => URL.revokeObjectURL(s.src))
  shots.value = images.map((f) => ({ src: URL.createObjectURL(f), width: 0, height: 0, items: [], toggled: new Set() }))
  if (!rememberRegions.value) regions.value = []
  editedText.value = null
  appliedText.value = null
  error.value = ''
  progress.value = { done: 0, total: images.length }

  for (const [i, img] of images.entries()) {
    try {
      const [items, size] = await Promise.all([recognize(img, tier.value), imageSize(img)])
      Object.assign(shots.value[i], { items, ...size })
    } catch (err) {
      error.value = `辨識失敗：${err instanceof Error ? err.message : String(err)}`
    }
    progress.value.done++
  }
  if (autoApply.value) apply('replace')
}

/** 原圖尺寸，用來把剔除範圍（比例）換算成像素 */
async function imageSize(file: Blob) {
  try {
    const bmp = await createImageBitmap(file)
    const size = { width: bmp.width, height: bmp.height }
    bmp.close()
    return size
  } catch {
    return { width: 0, height: 0 }
  }
}

function onFiles(event: Event) {
  const el = event.target as HTMLInputElement
  run([...(el.files ?? [])])
  el.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  run([...(event.dataTransfer?.files ?? [])])
}

// 在頁面任何地方 Ctrl+V 貼上截圖
function onPaste(event: ClipboardEvent) {
  const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
  if (!files.length) return
  event.preventDefault()
  run(files)
}

onMounted(() => window.addEventListener('paste', onPaste))
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  shots.value.forEach((s) => URL.revokeObjectURL(s.src))
})
</script>

<template>
  <dialog ref="dialog" class="dialog ocr-dialog" aria-labelledby="ocr-title">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="ocr-title">圖片辨識</h2>
        <button
          type="button"
          class="ghost icon"
          aria-label="關閉圖片辨識"
          title="關閉（辨識會在背景繼續）"
          @click="dialog?.close()"
        >
          ✕
        </button>
      </div>

      <span class="panel-options">
        <label>
          模型
          <select v-model="tier" :disabled="busy">
            <option v-for="m in MODEL_TIERS" :key="m.value" :value="m.value">{{ m.label }}</option>
          </select>
        </label>
        <label class="checkbox">
          <input v-model="normalize" type="checkbox" @change="editedText = null" />
          自動修正 O/X、時間格式
        </label>
        <label class="checkbox">
          <input v-model="autoApply" type="checkbox" />
          辨識完自動套用到完整時間軸
        </label>
      </span>

      <div
        class="dropzone"
        :class="{ dragging, compact: shots.length }"
        role="button"
        tabindex="0"
        @click="fileInput?.click()"
        @keydown.enter.space.prevent="fileInput?.click()"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFiles" />
        <p><strong>拖曳圖片到這裡</strong>、點擊選擇檔案，或直接 <kbd>Ctrl</kbd>+<kbd>V</kbd> 貼上截圖</p>
        <p v-if="!shots.length" class="muted">辨識完全在你的瀏覽器裡進行，圖片不會上傳。支援繁中、簡中、日文、英文；可一次放多張，會依序接起來。</p>
      </div>

      <p v-if="statusText" class="status"><span class="spinner" aria-hidden="true" />{{ statusText }}</p>
      <p v-if="error" class="status error">{{ error }}</p>

      <div v-if="shots.length" class="ocr-result">
        <section class="ocr-pane" aria-labelledby="ocr-shots-title">
          <div class="ocr-pane-head">
            <h3 id="ocr-shots-title">截圖</h3>
            <span v-if="hasItems" class="exclude-actions">
              <button
                type="button"
                class="small"
                :class="drawMode ? 'primary' : 'ghost'"
                :aria-pressed="drawMode"
                @click="drawMode = !drawMode"
              >
                {{ drawMode ? '框選中（點此結束）' : '框選範圍' }}
              </button>
              <button type="button" class="ghost small" :disabled="!hasExclusions" @click="clearExclusions">全部恢復</button>
            </span>
          </div>
          <div class="thumbs ocr-pane-body">
            <OcrPreview
              v-for="(shot, i) in shots"
              :key="shot.src"
              :src="shot.src"
              :width="shot.width"
              :height="shot.height"
              :items="shot.items"
              :regions="regions"
              :excluded="excludedSets[i]"
              :draw-mode="drawMode"
              @toggle="toggle(shot, $event)"
              @add-region="regions.push($event)"
              @remove-region="regions.splice($event, 1)"
            />
          </div>
          <p v-if="hasItems" class="ocr-pane-note muted">
            點文字框剔除／恢復（紅色是已剔除）；按「框選範圍」後在圖上拖曳，一次框掉一整塊，點紅色範圍的空白處取消。
          </p>
          <label v-if="hasItems" class="checkbox ocr-pane-note">
            <input v-model="rememberRegions" type="checkbox" />
            之後的截圖沿用剔除範圍
          </label>
        </section>

        <section class="ocr-pane" aria-labelledby="ocr-text-title">
          <div class="ocr-pane-head">
            <h3 id="ocr-text-title">辨識結果</h3>
            <span class="muted ocr-pane-hint">可以直接修改</span>
          </div>
          <textarea
            v-model="text"
            class="ocr-pane-body"
            spellcheck="false"
            aria-labelledby="ocr-text-title"
            placeholder="辨識結果會出現在這裡，可以先手動修正再套用到完整時間軸"
          />
        </section>

        <div v-if="suspicious.length" class="warning ocr-full" role="note">
          <p>以下幾行的 O/X 不是 5 個，可能有字沒認到，請對照截圖修正：</p>
          <ul>
            <li v-for="s in suspicious" :key="s.line">
              <span class="warning-line">第 {{ s.line }} 行</span><code>{{ s.text }}</code>
            </li>
          </ul>
        </div>

        <div class="ocr-footer ocr-full">
          <button type="button" class="ghost" :disabled="busy" title="不要這次的辨識結果，清掉截圖和文字" @click="clear">
            清除結果
          </button>
          <span v-if="pending && !busy" class="pending-hint">尚未套用</span>
          <span class="ocr-footer-apply">
            <button type="button" class="ghost" :disabled="!text.trim()" @click="apply('append')">附加到完整時間軸</button>
            <button type="button" class="primary" :disabled="!text.trim()" @click="apply('replace')">取代完整時間軸</button>
          </span>
        </div>
      </div>
    </div>
  </dialog>
</template>
