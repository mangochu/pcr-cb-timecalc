/**
 * 重新產生讀音表（src/data/readings.json）。
 * pnpm units 會順便產生；只改了 unitAliases.json（加暱稱）時跑這個就好：pnpm readings
 */
import { writeReadingsFile } from './readings.ts'

console.log(writeReadingsFile() ? '讀音表已更新' : '讀音表沒有變動')
