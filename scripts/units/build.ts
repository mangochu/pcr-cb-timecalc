import { MAX_PLAYABLE_ID, type Unit } from './shared.ts'

export interface UnitRow {
  unit_id: number
  unit_name: string | number
  kana: string | number
  search_area_width: string | number
}

/**
 * 玩家可以編進隊伍的列。
 * 站位值是 0 的是劇情、活動專用的版本（例如 119401 ペコリーヌ），不能編隊，也沒有頭像。
 * 不看開放時間：限定角色復刻時遊戲會把開放時間改成這次復刻的日期，拿來判斷會漏角色；資料庫有就收
 */
function playable(rows: UnitRow[]): UnitRow[] {
  return rows.filter((r) => r.unit_id < MAX_PLAYABLE_ID && Number(r.search_area_width) > 0)
}

/**
 * 合併日服、台服、國服的角色列，產生角色清單（頭像之後另外補）：
 * - 以日服的角色為準，台服、國服有同 ID 的就帶入譯名
 * - 同名的只留 ID 最小的（170101 是 105701 ジータ的另一個版本，資料一模一樣）
 */
export interface UnitAttributes {
  element: Map<number, number>
  attackType: Map<number, number>
  role: Map<number, number>
}

export function buildUnits(
  jpRows: UnitRow[],
  twRows: UnitRow[],
  attrs: Partial<UnitAttributes> = {},
  cnRows: UnitRow[] = [],
): Omit<Unit, 'icons'>[] {
  const twNames = new Map(playable(twRows).map((r) => [r.unit_id, String(r.unit_name)]))
  const cnNames = new Map(playable(cnRows).map((r) => [r.unit_id, String(r.unit_name)]))
  const seen = new Set<string>()
  const units: Omit<Unit, 'icons'>[] = []
  for (const r of playable(jpRows).sort((a, b) => a.unit_id - b.unit_id)) {
    const jp = String(r.unit_name)
    if (seen.has(jp)) continue
    seen.add(jp)
    const tw = twNames.get(r.unit_id)
    const cn = cnNames.get(r.unit_id)
    const element = attrs.element?.get(r.unit_id)
    const attackType = attrs.attackType?.get(r.unit_id)
    const role = attrs.role?.get(r.unit_id)
    units.push({
      id: r.unit_id,
      jp,
      kana: String(r.kana),
      ...(tw ? { tw } : {}),
      ...(cn ? { cn } : {}),
      range: Number(r.search_area_width),
      ...(element ? { element } : {}),
      ...(attackType ? { attackType } : {}),
      ...(role ? { role } : {}),
    })
  }
  return units
}

/** 一隻角色一行，git diff 才看得出是哪隻角色變了 */
export function stringifyUnitsFile(file: { versions: object; units: Unit[] }): string {
  const lines = file.units.map((u) => `    ${JSON.stringify(u)}`)
  return `{\n  "versions": ${JSON.stringify(file.versions)},\n  "units": [\n${lines.join(',\n')}\n  ]\n}\n`
}
