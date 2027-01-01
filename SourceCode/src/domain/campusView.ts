import { timeOf } from './time'
import type { Routine } from './studio'

// IDs are the authored viewpoints in Dragon7, not selectable real-world locations.
export const campusSites = [
  [11, '图书馆'],
  [18, '和平园'],
  [2, '水杉林'],
  [4, '紫霞湖'],
  [3, '时间广场'],
  [1, '二号路'],
  [10, '银杏广场'],
  [9, '主运动场'],
  [16, '南区运动场'],
  [6, '二道门'],
] as const
export type Site = (typeof campusSites)[number][0]
export const defaultSite: Record<Routine, Site> = {
  lift: 11,
  seated: 11,
  bend: 4,
  march: 1,
  heel: 10,
  sideLift: 2,
  open: 2,
  alternate: 3,
  stretch: 4,
  lunge: 9,
  high: 9,
  step: 16,
  leaves: 2,
  fruit: 18,
  copy: 3,
  beat: 9,
}
export type CameraMode = 'auto' | 'fixed' | 'light'
export function studyLight(now: number) {
  const hour = Number(timeOf(now).slice(0, 2))
  return hour < 6 || hour >= 19 ? 'night' : hour >= 17 ? 'dusk' : 'day'
}

export const studyPlaces = [
  ['library', '图书馆自习', 11],
  ['cedar', '水杉林自习', 2],
  ['lake', '紫霞湖自习', 4],
  ['snow', '雪落南理', 6],
  ['late', '深夜自习', 11],
] as const
export const skyNames = ['跟随时间', '清晨', '日间', '黄昏', '夜晚', '深夜'] as const
export function campusSky(now: number) {
  const h = Number(timeOf(now).slice(0, 2))
  return h < 6 || h >= 23 ? '深夜' : h < 9 ? '清晨' : h < 17 ? '日间' : h < 19 ? '黄昏' : '夜晚'
}
export const focusModes = ['标准', '沉浸', '极简'] as const
export const beatPeriods = [2000, 1500, 1200] // One motion and return over two beats at 60/80/100 BPM.
