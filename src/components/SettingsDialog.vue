<script setup lang="ts">
import { ref } from 'vue'
import type { FontSize, Theme } from '../composables/useSettings'
import { closeOnBackdrop } from '../lib/dialog'
import ChangelogDialog from './ChangelogDialog.vue'

const theme = defineModel<Theme>('theme', { required: true })
const fontSize = defineModel<FontSize>('fontSize', { required: true })
const colorTime = defineModel<boolean>('colorTime', { required: true })
const colorOps = defineModel<boolean>('colorOps', { required: true })

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: '跟隨系統' },
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
]
const FONT_SIZES: { value: FontSize; label: string }[] = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
]

const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })
const changelog = ref<InstanceType<typeof ChangelogDialog>>()
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="settings-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="settings-title">設定</h2>
        <button type="button" class="ghost icon" aria-label="關閉設定" title="關閉" @click="dialog?.close()">✕</button>
      </div>

      <fieldset class="settings-section">
        <legend>外觀</legend>
        <div class="segmented" role="group" aria-label="外觀">
          <button
            v-for="t in THEMES"
            :key="t.value"
            type="button"
            :aria-pressed="theme === t.value"
            @click="theme = t.value"
          >
            {{ t.label }}
          </button>
        </div>
      </fieldset>

      <fieldset class="settings-section">
        <legend>時間軸字體大小</legend>
        <div class="segmented" role="group" aria-label="時間軸字體大小">
          <button
            v-for="f in FONT_SIZES"
            :key="f.value"
            type="button"
            :aria-pressed="fontSize === f.value"
            @click="fontSize = f.value"
          >
            {{ f.label }}
          </button>
        </div>
        <p class="settings-hint">只影響完整時間軸、換算結果和圖片辨識結果的文字。</p>
      </fieldset>

      <fieldset class="settings-section">
        <legend>換算結果上色</legend>
        <label class="checkbox">
          <input v-model="colorTime" type="checkbox" />
          時間上色
        </label>
        <label class="checkbox">
          <input v-model="colorOps" type="checkbox" />
          操作上色（跟前一個不同的 O/X、auto on/off）
        </label>
      </fieldset>

      <div class="settings-footer">
        <button type="button" class="ghost" @click="changelog?.open()">功能更新紀錄</button>
        <a class="link-button" href="https://github.com/mangochu/pcr-cb-timecalc" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
          GitHub
        </a>
      </div>
    </div>
    <!-- 疊在設定上面開，關掉後回到設定 -->
    <ChangelogDialog ref="changelog" />
  </dialog>
</template>
