<script setup lang="ts">
import { ref } from 'vue'
import { CHANGELOG } from '../lib/changelog'
import { closeOnBackdrop } from '../lib/dialog'

const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" class="dialog wide" aria-labelledby="changelog-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="changelog-title">功能更新紀錄</h2>
        <button type="button" class="ghost icon" aria-label="關閉功能更新紀錄" title="關閉" @click="dialog?.close()">
          ✕
        </button>
      </div>
      <div class="changelog">
        <section v-for="entry in CHANGELOG" :key="entry.date" class="changelog-entry">
          <h3>{{ entry.date }}</h3>
          <ul>
            <li v-for="item in entry.items" :key="item">{{ item }}</li>
          </ul>
        </section>
      </div>
    </div>
  </dialog>
</template>
