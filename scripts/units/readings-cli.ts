/**
 * 重新產生比對用的讀音表和繁簡對照表（src/data/readings.json、charFolds.json）。
 * pnpm units 會順便產生；只改了 unitAliases.json（加暱稱）時跑這個就好：pnpm readings
 */
import { writeMatchData } from './readings.ts'

console.log(writeMatchData() ? '讀音表、繁簡對照表已更新' : '讀音表、繁簡對照表沒有變動')
