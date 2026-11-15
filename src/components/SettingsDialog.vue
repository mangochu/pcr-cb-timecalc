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
      </div>
    </div>
    <!-- 疊在設定上面開，關掉後回到設定 -->
    <ChangelogDialog ref="changelog" />
  </dialog>
</template>
