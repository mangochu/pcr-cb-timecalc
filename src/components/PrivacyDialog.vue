<script setup lang="ts">
import { ref } from 'vue'
import { REPORT_URL } from '../config'
import { closeOnBackdrop } from '../lib/dialog'

const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" class="dialog wide" aria-labelledby="privacy-title" @click="closeOnBackdrop">
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="privacy-title">隱私與聲明</h2>
        <button type="button" class="ghost icon" aria-label="關閉隱私與聲明" title="關閉" @click="dialog?.close()">
          ✕
        </button>
      </div>
      <div class="changelog privacy">
        <section class="changelog-entry">
          <h3>你的資料</h3>
          <p>時間軸、紀錄和設定都只存在這個瀏覽器裡，不會上傳。截圖辨識也在你的裝置上執行，圖片不會送出去。</p>
        </section>
        <section class="changelog-entry">
          <h3>使用次數統計</h3>
          <!-- Cloudflare Web Analytics 的 token 在 vite.config.ts；拿掉統計時這段也要拿掉 -->
          <p>使用 Cloudflare Web Analytics 統計瀏覽次數，不使用 cookie，也不追蹤個人。</p>
        </section>
        <section v-if="REPORT_URL" class="changelog-entry">
          <h3>回報沒認出的角色名</h3>
          <p>
            時間軸裡有認不出的角色名、你又自己選了角色時，存紀錄會送出「那個名字」和「選的角色」，用來增加暱稱。不會送出整份時間軸，也不會保存 IP 或其他可以認出你的資料。可以在設定關閉。
          </p>
        </section>
        <section class="changelog-entry">
          <h3>聲明</h3>
          <p>
            本工具為玩家自製，與 Cygames 及各伺服器營運商無關。角色名稱、頭像等遊戲素材的著作權屬於 <span class="nowrap">© Cygames, Inc.</span>
          </p>
        </section>
      </div>
    </div>
  </dialog>
</template>
