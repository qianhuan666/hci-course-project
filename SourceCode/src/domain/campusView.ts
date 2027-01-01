import { timeOf } from './time'
import type { Routine } from './studio'

// IDs are the authored viewpoints in Dragon7, not selectable real-world locations.
export const campusSites = [
  [11, '图书馆'],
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
  fruit: 10,
  copy: 3,
  beat: 9,
}
export type CameraMode = 'auto' | 'fixed' | 'light'
export function studyLight(now: number) {
  const hour = Number(timeOf(now).slice(0, 2))
  return hour < 6 || hour >= 19 ? 'night' : hour >= 17 ? 'dusk' : 'day'
}
