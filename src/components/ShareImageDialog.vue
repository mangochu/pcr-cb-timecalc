<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { closeOnBackdrop } from '../lib/dialog'
import { canvasToBlob, renderShareImage, type ImageTheme } from '../lib/shareImage'
import { FULL_TIME, formatTime } from '../lib/timeline'
import type { NameLang, TeamMember } from '../lib/units'

/**
 * 分享圖片：隊伍＋時間軸整理成一張 PNG，可以複製、下載，手機上可以直接分享到聊天 App。
 * 時間軸可以選換算結果或完整 1:30
 */
const props = defineProps<{
  input: string
  /** 換算結果；秒數不正確時沒有 */
  result: string | null
  remaining: number | null
  team: TeamMember[]
  /** 還沒選版本的角色數，不會畫進圖片 */
  pendingCount: number
  star6ByDefault: boolean
  nameLang: NameLang
  colorTime: boolean
  colorOps: boolean
}>()
const emit = defineEmits<{ toast: [message: string] }>()

type Source = 'result' | 'full'
const THEMES: { value: ImageTheme; label: string }[] = [
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
]

const dialog = ref<HTMLDialogElement>()
const title = ref('')
const source = ref<Source>('result')
const theme = ref<ImageTheme>('light')
const blob = ref<Blob | null>(null)
const previewUrl = ref('')
const rendering = ref(false)
const isOpen = ref(false)

const isCompensation = computed(() => props.remaining !== null && props.remaining < FULL_TIME)
const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
const fileName = computed(() => `${(title.value.trim() || 'pcr-timeline').replace(/[\\/:*?"<>|]/g, '_')}.png`)
const file = computed(() => (blob.value ? new File([blob.value], fileName.value, { type: 'image/png' }) : null))
const canShare = computed(() => !!file.value && !!navigator.canShare?.({ files: [file.value] }))

function open(defaultTitle: string) {
  title.value = defaultTitle
  source.value = isCompensation.value ? 'result' : 'full'
  // 預設跟著目前畫面的深淺色
  const dataTheme = document.documentElement.dataset.theme
  theme.value =
    dataTheme === 'dark' || (dataTheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'
  isOpen.value = true
  dialog.value?.showModal()
}

// 選項變動就重畫；用序號避免慢的舊結果蓋掉新的
let generation = 0
watch(
  () => [isOpen.value, title.value, source.value, theme.value, props.input, props.result, props.team, props.nameLang] as const,
  async () => {
    if (!isOpen.value) return
    const current = ++generation
    rendering.value = true
    const useResult = source.value === 'result' && props.result !== null && props.remaining !== null
    try {
      const canvas = await renderShareImage({
        title: title.value.trim() || '時間軸',
        subtitle: useResult ? `補償刀 ${formatTime(props.remaining!)}` : `完整時間軸 ${formatTime(FULL_TIME)}`,
        team: props.team,
        star6ByDefault: props.star6ByDefault,
        nameLang: props.nameLang,
        text: useResult ? props.result! : props.input,
        theme: theme.value,
        colorTime: props.colorTime,
        colorOps: props.colorOps,
        footer: '戰隊戰出刀工具 · mangochu.github.io/pcr-cb-timecalc',
      })
      const next = await canvasToBlob(canvas)
      if (current !== generation) return
      blob.value = next
      if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
      previewUrl.value = URL.createObjectURL(next)
    } catch {
      if (current === generation) emit('toast', '產生圖片失敗')
    } finally {
      if (current === generation) rendering.value = false
    }
  },
)

onBeforeUnmount(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})

async function copyImage() {
  if (!blob.value) return
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob.value })])
    emit('toast', '已複製圖片')
  } catch {
    emit('toast', '複製失敗，請改用下載')
  }
}

function download() {
  if (!previewUrl.value) return
  const a = document.createElement('a')
  a.href = previewUrl.value
  a.download = fileName.value
  a.click()
}

async function share() {
  if (!file.value) return
  try {
    // 只分享圖片：加上 title／text 的話，有些聊天 App 會把標題另外當成一則文字訊息送出
    await navigator.share({ files: [file.value] })
  } catch (e) {
    // 使用者自己取消不算失敗
    if ((e as Error).name !== 'AbortError') emit('toast', '分享失敗，請改用下載')
  }
}

defineExpose({ open })
</script>

<template>
  <dialog
    ref="dialog"
    class="dialog wide share-image-dialog"
    aria-labelledby="share-image-title"
    @click="closeOnBackdrop"
    @close="isOpen = false"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="share-image-title">分享圖片</h2>
        <button type="button" class="ghost icon" aria-label="關閉分享圖片" title="關閉" @click="dialog?.close()">✕</button>
      </div>

      <label class="field">
        <span class="field-label">標題</span>
        <input v-model="title" class="text-input" placeholder="例如：五王 狂暴 涅妃真穗" />
      </label>

      <div class="share-image-options">
        <div class="segmented" role="group" aria-label="時間軸">
          <button type="button" :aria-pressed="source === 'result'" :disabled="result === null" @click="source = 'result'">
            換算結果<template v-if="remaining !== null">（{{ formatTime(remaining) }}）</template>
          </button>
          <button type="button" :aria-pressed="source === 'full'" @click="source = 'full'">完整時間軸</button>
        </div>
        <div class="segmented" role="group" aria-label="配色">
          <button v-for="t in THEMES" :key="t.value" type="button" :aria-pressed="theme === t.value" @click="theme = t.value">
            {{ t.label }}
          </button>
        </div>
      </div>

      <p v-if="!team.length" class="settings-hint">還沒設定隊伍，圖片裡只會有時間軸。</p>
      <p v-else-if="pendingCount" class="settings-hint">有 {{ pendingCount }} 隻角色還沒選版本，不會出現在圖片裡。</p>

      <div class="share-image-preview" :class="{ busy: rendering }">
        <img v-if="previewUrl" :src="previewUrl" alt="分享圖片預覽" />
        <span v-else class="spinner" aria-hidden="true" />
      </div>

      <div class="dialog-actions">
        <button type="button" class="ghost" :disabled="!blob" @click="download">下載</button>
        <button v-if="canCopy" type="button" :class="canShare ? 'ghost' : 'primary'" :disabled="!blob" @click="copyImage">
          複製圖片
        </button>
        <button v-if="canShare" type="button" class="primary" @click="share">分享</button>
      </div>
    </div>
  </dialog>
</template>
