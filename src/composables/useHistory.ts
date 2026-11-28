import { useStorage } from './useStorage'
import { convertTimeline } from '../lib/timeline'
import type { SharedEntry } from '../lib/share'
import { encodeTeam, type TeamMember } from '../lib/units'

export interface HistoryEntry {
  id: string
  savedAt: number
  title: string
  remaining: number
  input: string
  output: string
  /** 隊伍；加這個功能之前存的紀錄沒有 */
  team?: TeamMember[]
}

type NewEntry = Omit<HistoryEntry, 'id' | 'savedAt' | 'title'> & { title?: string }

export const MAX_ENTRIES = 30

/** 沒填標題時用時間軸的第一行 */
export function defaultTitle(input: string): string {
  return (input.split(/\r?\n/).find((l) => l.trim()) ?? '').trim().slice(0, 40)
}

type Comparable = Pick<SharedEntry, 'input' | 'remaining' | 'title' | 'team'>

/**
 * 匯入時判斷「是不是同一筆」：標題、秒數、時間軸、隊伍都一樣才算。
 * 只看時間軸和秒數的話，同一份軸換了角色或標題另存的紀錄，匯入時會被當成重複略過
 */
function sameEntry(a: Comparable, b: Comparable): boolean {
  const title = (e: Comparable) => e.title || defaultTitle(e.input)
  const team = (e: Comparable) => (e.team?.length ? encodeTeam(e.team).join() : '')
  return a.input === b.input && a.remaining === b.remaining && title(a) === title(b) && team(a) === team(b)
}

export function useHistory() {
  const entries = useStorage<HistoryEntry[]>('history', [])

  /** 同一份時間軸存過的標題（不管秒數），用來預填 */
  function findTitle(input: string): string | undefined {
    return entries.value.find((e) => e.input === input)?.title
  }

  /**
   * 沒給標題時沿用同一份時間軸存過的標題，避免複製時把自訂標題蓋掉。
   * replaceId：覆蓋這一筆（載入紀錄、改過時間軸後覆蓋存檔），位置不變；asNew：一定新增一筆；
   * 都沒給（複製時自動存）：同一份時間軸＋同樣秒數已經存過就原地更新，保留使用者排好的順序；新的放最上面。
   * 回傳存好的那筆的 id
   */
  function save({ title, ...entry }: NewEntry, how: { replaceId?: string; asNew?: boolean } = {}): string {
    const resolvedTitle = title ?? findTitle(entry.input) ?? defaultTitle(entry.input)
    const same = (e: HistoryEntry) => e.input === entry.input && e.remaining === entry.remaining
    // asNew：另存新紀錄，內容一樣也新增一筆（例如換個標題留一份）
    const target = how.asNew
      ? undefined
      : how.replaceId && entries.value.some((e) => e.id === how.replaceId)
        ? how.replaceId
        : entries.value.find(same)?.id
    const saved = { ...entry, title: resolvedTitle, savedAt: Date.now() }
    if (target) {
      entries.value = entries.value.map((e) => (e.id === target ? { ...saved, id: e.id } : e))
      return target
    }
    const id = crypto.randomUUID()
    entries.value = [{ ...saved, id }, ...entries.value].slice(0, MAX_ENTRIES)
    return id
  }

  function get(id: string | null | undefined): HistoryEntry | undefined {
    return id ? entries.value.find((e) => e.id === id) : undefined
  }

  /** 紀錄裡已經有一模一樣的（匯入時略過） */
  function has(item: Comparable): boolean {
    return entries.value.some((e) => sameEntry(e, item))
  }

  /** 匯入別人分享的紀錄：已經有一模一樣的略過，新的依原順序放最上面 */
  function importEntries(items: SharedEntry[]): { added: number; skipped: number } {
    const fresh = items.filter((item, i) => !has(item) && items.findIndex((x) => sameEntry(x, item)) === i)
    const now = Date.now()
    const added: HistoryEntry[] = fresh.map((item) => ({
      id: crypto.randomUUID(),
      savedAt: now,
      title: item.title || defaultTitle(item.input),
      remaining: item.remaining,
      input: item.input,
      output: convertTimeline(item.input, { remaining: item.remaining }).text,
      ...(item.team ? { team: item.team } : {}),
    }))
    entries.value = [...added, ...entries.value].slice(0, MAX_ENTRIES)
    return { added: added.length, skipped: items.length - added.length }
  }

  function remove(id: string) {
    entries.value = entries.value.filter((e) => e.id !== id)
  }

  function clear() {
    entries.value = []
  }

  return { entries, findTitle, save, get, has, importEntries, remove, clear }
}
