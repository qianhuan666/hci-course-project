import { timeOf } from '../../domain/time'
import css from './Focus.module.css'

export function studyLight(now: number) {
  const hour = Number(timeOf(now).slice(0, 2))
  return hour < 6 || hour >= 19 ? 'night' : hour >= 17 ? 'dusk' : 'day'
}

export function WindowScene() {
  return (
    <>
      <div className={css.view} aria-hidden="true">
        <div className={css.garden} />
        <div className={css.frame} />
      </div>
      <div className={css.table} aria-hidden="true" />
    </>
  )
}
