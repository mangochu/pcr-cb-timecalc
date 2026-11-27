<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

/** 頁面一直開著時，多久檢查一次有沒有新版 */
const CHECK_INTERVAL = 30 * 60 * 1000

let registration: ServiceWorkerRegistration | undefined
let timer: ReturnType<typeof setInterval> | undefined

function check() {
  if (registration && navigator.onLine) registration.update().catch(() => undefined)
}

// 切回這個分頁時也檢查一次（手機上常常是一直放在背景）
function onVisible() {
  if (document.visibilityState === 'visible') check()
}

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, r) {
    registration = r
    timer = setInterval(check, CHECK_INTERVAL)
    document.addEventListener('visibilitychange', onVisible)
  },
})

onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<template>
  <div v-if="needRefresh" class="update-toast" role="status">
    <span>有新版本可以更新</span>
    <span class="actions">
      <button type="button" class="ghost" @click="needRefresh = false">稍後</button>
      <button type="button" class="primary" @click="updateServiceWorker(true)">更新</button>
    </span>
  </div>
</template>
