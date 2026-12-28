<script setup lang="ts">
import { computed, ref } from 'vue'
import { changelogFor, type ChangelogTab } from '../lib/changelog'
import { closeOnBackdrop } from '../lib/dialog'

const TABS: { value: ChangelogTab; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'items', label: '功能更新' },
  { value: 'names', label: '名稱辨識' },
]

const dialog = ref<HTMLDialogElement>()
const tab = ref<ChangelogTab>('all')
const entries = computed(() => changelogFor(tab.value))
const list = ref<HTMLElement>()

function select(value: ChangelogTab) {
  tab.value = value
  // 換頁籤從最上面開始看
  list.value?.scrollTo({ top: 0 })
}

defineExpose({ open: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" class="dialog wide" aria-labelledby="changelog-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="changelog-title">更新紀錄</h2>
        <button type="button" class="ghost icon" aria-label="關閉更新紀錄" title="關閉" @click="dialog?.close()">
          ✕
        </button>
      </div>
      <div class="segmented changelog-tabs" role="group" aria-label="更新紀錄分類">
        <button
          v-for="t in TABS"
          :key="t.value"
          type="button"
          :aria-pressed="tab === t.value"
          @click="select(t.value)"
        >
          {{ t.label }}
        </button>
      </div>
      <div ref="list" class="changelog">
        <section v-for="entry in entries" :key="entry.date" class="changelog-entry">
          <h3>{{ entry.date }}</h3>
          <ul>
            <li v-for="item in entry.items" :key="item">{{ item }}</li>
          </ul>
        </section>
      </div>
    </div>
  </dialog>
</template>
