import { Link, useLocation } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { currentStudy, currentActivity, studySeconds } from '../../domain/selectors'
import css from './CampusBreak.module.css'

const activities = {
  quick: ['肩颈放松', '1 分钟', '/study/stretch?course=quick'],
  wake: ['校园唤醒', '3 分钟', '/study/wake?minutes=3'],
  leaves: ['水杉林采叶', '坐姿可玩', '/move/studio?routine=leaves'],
  snow: ['雪境呼吸', '湖畔引导', '/rest/breathe?scene=snow'],
  copy: ['杉团模仿秀', '动作挑战', '/move/studio?routine=copy'],
  walk: ['体感漫步', '原地踏步', '/move/walk-scene'],
  beat: ['校园节奏操', '跟拍运动', '/move/studio?routine=beat'],
} as const
type Item = keyof typeof activities
const choices: Record<string, Item[]> = {
  interval: ['quick', 'wake', 'leaves', 'snow'],
  seated: ['wake', 'quick'],
  play: ['copy', 'leaves'],
  move: ['leaves', 'walk', 'beat'],
  mood: ['snow'],
  shoulder: [],
  rest: ['snow'],
}
export function CampusBreak({ need = 'interval', close }: { need?: string; close?: () => void }) {
  const { state, minutes } = useApp()
  const now = useNow()
  const { pathname } = useLocation()
  const study = currentStudy(state)
  const extended = study && studySeconds(state, study, now) >= 45 * 60
  const interval = need === 'interval'
  const list = choices[need]
  if (!list || currentActivity(state) || (!interval && minutes === 0)) return null
  const items = (
    !interval && extended && need === 'move' ? ['wake' as const, ...list] : list
  ).filter((k) => k !== 'wake' || interval || minutes === undefined || minutes >= 3)
  if (!items.length) return null
  return (
    <section className={css.breaks} aria-label="杉团校园练习">
      <strong>
        {interval
          ? '和杉团换个地方歇一会'
          : extended && items.includes('wake')
            ? '已学习一段时间，可以先舒展一下'
            : need === 'mood' || need === 'rest'
              ? '想放慢节奏，可以试试湖畔呼吸'
              : need === 'play'
                ? '跟着杉团玩一轮'
                : '想轻松活动，可以原地完成'}
      </strong>
      <div>
        {items.map((k) => {
          const [title, desc, to] = activities[k]
          return (
            <Link key={k} to={to} aria-label={title} state={{ from: pathname }} onClick={close}>
              {title}
              <small>{desc}</small>
            </Link>
          )
        })}
      </div>
      <small>
        {study
          ? '开始练习才会暂停学习，保存后可回到原任务。'
          : '先查看示范，由你决定是否开启相机。'}
      </small>
    </section>
  )
}
