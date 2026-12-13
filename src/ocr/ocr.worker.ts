/// <reference lib="webworker" />
import { PaddleOcrService, V6_MEDIUM_MODEL, V6_SMALL_MODEL, V6_TINY_MODEL, type ModelUrls } from 'ppu-paddle-ocr/web'
import type { ModelTier, OcrRequest, OcrResponse } from './protocol'
import { isUsable } from '../lib/ocrRegions'
import { readGrid, type Pixels } from '../lib/ocrGrid'

// PP-OCRv6：單一模型同時涵蓋繁中、簡中、日文、英文
const MODELS: Record<ModelTier, ModelUrls> = {
  tiny: V6_TINY_MODEL,
  small: V6_SMALL_MODEL,
  medium: V6_MEDIUM_MODEL,
}
const CACHE_NAME = 'pcr-ocr-models-v1'

let service: PaddleOcrService | null = null
let currentTier: ModelTier | null = null
let queue = Promise.resolve()

function post(msg: OcrResponse) {
  self.postMessage(msg)
}

// 模型檔很大，存進 Cache Storage，之後開頁面不用重新下載
async function cachedFetch(url: string): Promise<ArrayBuffer> {
  // 非 https 的頁面（例如手機用區網 IP 連開發伺服器）沒有 Cache Storage，就不快取
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME).catch(() => null)
  const hit = await cache?.match(url)
  if (hit) return hit.arrayBuffer()
  const res = await fetch(url, { referrerPolicy: 'no-referrer' })
  if (!res.ok) throw new Error(`模型下載失敗：${url}`)
  await cache?.put(url, res.clone()).catch(() => undefined)
  return res.arrayBuffer()
}

async function getService(tier: ModelTier, id: number): Promise<PaddleOcrService> {
  if (service && currentTier === tier) return service
  post({ type: 'loading-model', id })
  await service?.destroy()
  service = null

  const urls = MODELS[tier]
  const [detection, recognition, charactersDictionary] = await Promise.all([
    cachedFetch(urls.detection),
    cachedFetch(urls.recognition),
    cachedFetch(urls.charactersDictionary),
  ])
  const next = new PaddleOcrService({ model: { detection, recognition, charactersDictionary } })
  await next.initialize()
  service = next
  currentTier = tier
  return next
}

/** 解碼失敗（格式不支援等）就不認表格，照一般文字辨識 */
async function decodePixels(image: ArrayBuffer): Promise<Pixels | null> {
  try {
    const bitmap = await createImageBitmap(new Blob([image]))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  } catch {
    return null
  }
}

async function handle({ id, tier, image }: OcrRequest) {
  try {
    const ocr = await getService(tier, id)
    post({ type: 'recognizing', id })
    // 表格式時間軸要直接看像素認格子，辨識模型可能會用掉 image，先解碼一份
    const pixels = await decodePixels(image)
    // 每個框各自辨識（預設是同一列的框拼起來一起認，整列共用一個信心分數）：
    // 截到旁邊的遊戲畫面時，雜訊會把同一列時間軸的分數拉低，整行被當成低信心丟掉
    const result = await ocr.recognize(image, { strategy: 'per-box' })
    // 每段文字連同位置一起傳回去，畫面上才能畫框、讓使用者剔除不要的範圍
    let items = result.lines
      .flatMap((line) => line.map((r) => ({ text: r.text.trim(), box: r.box, confidence: r.confidence })))
      .filter(isUsable)
    if (pixels) items = readGrid(items, pixels)
    post({ type: 'result', id, text: result.text, items, confidence: result.confidence })
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
  }
}

self.onmessage = (event: MessageEvent<OcrRequest>) => {
  queue = queue.then(() => handle(event.data))
}
