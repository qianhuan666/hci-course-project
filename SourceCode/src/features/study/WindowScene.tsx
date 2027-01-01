export { studyLight } from '../../domain/campusView'
import css from './Focus.module.css'

export function WindowScene({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <div className={css.view} aria-hidden="true">
        {children ?? <div className={css.garden} />}
        <div className={css.frame} />
      </div>
      <div className={css.table} aria-hidden="true" />
    </>
  )
}
