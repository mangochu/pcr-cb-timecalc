<script setup lang="ts">
import { computed, ref } from 'vue'
import { regionFromPoints, type OcrItem, type Region } from '../lib/ocrRegions'

const props = defineProps<{
  src: string
  width: number
  height: number
  items: OcrItem[]
  regions: Region[]
  excluded: ReadonlySet<number>
  /** 觸控時要開啟框選才會用拖曳畫範圍，不然拖曳是捲動畫面；滑鼠一律可以拖曳 */
  drawMode: boolean
}>()

const emit = defineEmits<{
  toggle: [index: number]
  addRegion: [region: Region]
  removeRegion: [index: number]
}>()

const svg = ref<SVGSVGElement>()
/** 拖曳中：起點和目前位置（0~1 比例） */
const drag = ref<{ ax: number; ay: number; bx: number; by: number; moved: boolean; draw: boolean } | null>(null)
const draft = computed(() => (drag.value?.moved && drag.value.draw ? regionFromPoints(drag.value.ax, drag.value.ay, drag.value.bx, drag.value.by) : null))

/** 移動超過這麼多螢幕像素才算拖曳，不然算點擊 */
const DRAG_THRESHOLD = 6

function toRatio(e: PointerEvent) {
  const rect = svg.value!.getBoundingClientRect()
  return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height, rect }
}

function onDown(e: PointerEvent) {
  if (e.button !== 0) return
  const draw = e.pointerType === 'mouse' || props.drawMode
  if (draw) svg.value?.setPointerCapture(e.pointerId)
  const p = toRatio(e)
  drag.value = { ax: p.x, ay: p.y, bx: p.x, by: p.y, moved: false, draw }
}

function onMove(e: PointerEvent) {
  if (!drag.value) return
  const p = toRatio(e)
  drag.value.bx = p.x
  drag.value.by = p.y
  const dx = (p.x - drag.value.ax) * p.rect.width
  const dy = (p.y - drag.value.ay) * p.rect.height
  if (Math.hypot(dx, dy) > DRAG_THRESHOLD) drag.value.moved = true
}

function onUp() {
  const d = drag.value
  drag.value = null
  if (!d) return
  if (d.moved) {
    if (!d.draw) return
    const r = regionFromPoints(d.ax, d.ay, d.bx, d.by)
    if (r.w > 0 && r.h > 0) emit('addRegion', r)
    return
  }
  // 點擊：點到文字框就切換剔除／保留；點到剔除範圍的空白處就移除那個範圍
  const px = d.ax * props.width
  const py = d.ay * props.height
  const hit = props.items
    .map((item, i) => ({ i, b: item.box }))
    .filter(({ b }) => px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height)
    .sort((a, b) => a.b.width * a.b.height - b.b.width * b.b.height)[0]
  if (hit) return emit('toggle', hit.i)
  const region = props.regions.findIndex((r) => d.ax >= r.x && d.ax <= r.x + r.w && d.ay >= r.y && d.ay <= r.y + r.h)
  if (region >= 0) emit('removeRegion', region)
}
</script>

<template>
  <div class="ocr-preview" :class="{ drawing: drawMode }">
    <img :src="src" alt="上傳的截圖" draggable="false" />
    <svg
      v-if="width && height"
      ref="svg"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="none"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="drag = null"
    >
      <rect
        v-for="(r, i) in regions"
        :key="`r${i}`"
        class="region"
        :x="r.x * width"
        :y="r.y * height"
        :width="r.w * width"
        :height="r.h * height"
        vector-effect="non-scaling-stroke"
      />
      <rect
        v-for="(item, i) in items"
        :key="i"
        class="box"
        :class="{ excluded: excluded.has(i) }"
        :x="item.box.x"
        :y="item.box.y"
        :width="item.box.width"
        :height="item.box.height"
        vector-effect="non-scaling-stroke"
      >
        <title>{{ excluded.has(i) ? '已剔除' : '保留' }}：{{ item.text }}</title>
      </rect>
      <rect
        v-if="draft"
        class="region draft"
        :x="draft.x * width"
        :y="draft.y * height"
        :width="draft.w * width"
        :height="draft.h * height"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  </div>
</template>
