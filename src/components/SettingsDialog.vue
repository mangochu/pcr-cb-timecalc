<script setup lang="ts">
import { ref } from 'vue'
import type { FontSize, Theme } from '../composables/useSettings'
import { NAME_LANGS, type NameLang } from '../lib/units'
import { closeOnBackdrop } from '../lib/dialog'
import ChangelogDialog from './ChangelogDialog.vue'
import HighlightedTimeline from './HighlightedTimeline.vue'
import PrivacyDialog from './PrivacyDialog.vue'
import { REPORT_URL } from '../config'

const theme = defineModel<Theme>('theme', { required: true })
const fontSize = defineModel<FontSize>('fontSize', { required: true })
const colorTime = defineModel<boolean>('colorTime', { required: true })
const colorOps = defineModel<boolean>('colorOps', { required: true })
const star6ByDefault = defineModel<boolean>('star6ByDefault', { required: true })
const reportNames = defineModel<boolean>('reportNames', { required: true })
const nameLang = defineModel<NameLang>('nameLang', { required: true })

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

/** 上色設定的預覽：時間、跟前一個不同的 O/X 和 auto 會上色 */
const COLOR_SAMPLE = `1:30 OOXOO auto off
1:12 OOOOO
0:58 OOXOO auto on
0:41 XOXOO`

const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })
const changelog = ref<InstanceType<typeof ChangelogDialog>>()
const privacy = ref<InstanceType<typeof PrivacyDialog>>()

const REPO_URL = 'https://github.com/mangochu/pcr-cb-timecalc'
const version = __APP_VERSION__
/** 只有乾淨的 commit 才連到 GitHub（-dirty、dev 是本機建置，GitHub 上沒有） */
const commitUrl = /^[0-9a-f]+$/.test(version) ? `${REPO_URL}/commit/${version}` : null
// 固定用台灣時間（UTC+8，沒有夏令時間）顯示，大家回報時看到的時間才一致。
// 自己組「2026/12/01 14:06」、不用 Intl.DateTimeFormat：第一次建立要載入語系資料，會拖慢開頁面
const buildTime = (() => {
  const d = new Date(Date.parse(__BUILD_TIME__) + 8 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
})()
</script>

<template>
  <dialog ref="dialog" class="dialog settings-dialog" aria-labelledby="settings-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="settings-title">設定</h2>
        <button type="button" class="ghost icon" aria-label="關閉設定" title="關閉" @click="dialog?.close()">✕</button>
      </div>

      <section class="settings-group" aria-labelledby="settings-display">
        <h3 id="settings-display">顯示</h3>
        <div class="settings-row">
          <span id="settings-theme" class="settings-label">外觀</span>
          <div class="segmented" role="group" aria-labelledby="settings-theme">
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
        </div>
        <div class="settings-row">
          <span id="settings-font" class="settings-label">時間軸字體大小</span>
          <div class="segmented" role="group" aria-labelledby="settings-font">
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
        </div>
        <p class="settings-hint">字體大小只影響完整時間軸、換算結果和圖片辨識結果。</p>
      </section>

      <section class="settings-group" aria-labelledby="settings-color">
        <h3 id="settings-color">換算結果上色</h3>
        <div class="settings-checks">
          <label class="checkbox">
            <input v-model="colorTime" type="checkbox" />
            時間上色
          </label>
          <label class="checkbox">
            <input v-model="colorOps" type="checkbox" />
            操作上色
          </label>
        </div>
        <div class="settings-preview" aria-label="上色預覽">
          <HighlightedTimeline :text="COLOR_SAMPLE" :color-time="colorTime" :color-ops="colorOps" />
        </div>
        <p class="settings-hint">操作上色：跟前一個操作不同的 O/X 和 auto on/off 標成紅色。</p>
      </section>

      <section class="settings-group" aria-labelledby="settings-units">
        <h3 id="settings-units">角色</h3>
        <div class="settings-row stack">
          <span id="settings-name-lang" class="settings-label">角色名稱</span>
          <div class="segmented" role="group" aria-labelledby="settings-name-lang">
            <button
              v-for="l in NAME_LANGS"
              :key="l.value"
              type="button"
              :aria-pressed="nameLang === l.value"
              @click="nameLang = l.value"
            >
              {{ l.label }}
            </button>
          </div>
          <p class="settings-hint">
            隊伍、選角視窗和分享圖片用哪個版本的官方角色名，完整時間軸的「換成…名」也換成這個語言；還沒有官方譯名的角色會用最接近的寫法。
          </p>
        </div>
        <label class="checkbox">
          <input v-model="star6ByDefault" type="checkbox" />
          預設顯示 6 星頭像（有 6 星的角色才會換）
        </label>
      </section>

      <section v-if="REPORT_URL" class="settings-group" aria-labelledby="settings-report">
        <h3 id="settings-report">協助改善</h3>
        <label class="checkbox">
          <input v-model="reportNames" type="checkbox" />
          回報沒認出的角色名
        </label>
        <p class="settings-hint">匿名送出認不出的名字和你選的角色，用來增加暱稱。</p>
      </section>

      <div class="settings-footer">
        <button type="button" class="ghost" @click="changelog?.open()">更新紀錄</button>
        <button type="button" class="ghost" @click="privacy?.open()">隱私與聲明</button>
        <a class="link-button" :href="REPO_URL" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
          <span class="link-label">GitHub</span>
        </a>
      </div>
      <p class="settings-version">
        版本
        <a v-if="commitUrl" :href="commitUrl" target="_blank" rel="noopener noreferrer">{{ version }}</a>
        <span v-else>{{ version }}</span>
        · 更新於 {{ buildTime }}
      </p>
    </div>
    <!-- 疊在設定上面開，關掉後回到設定 -->
    <ChangelogDialog ref="changelog" />
    <PrivacyDialog ref="privacy" />
  </dialog>
</template>
