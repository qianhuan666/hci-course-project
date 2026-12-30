import css from './CameraGuide.module.css'

export function CameraGuide({
  full = false,
  countdown,
  lost = false,
}: {
  full?: boolean
  countdown?: number
  lost?: boolean
}) {
  return (
    <div className={css.guide} aria-hidden="true" data-lost={lost}>
      <svg viewBox={full ? '0 0 180 300' : '0 0 180 150'}>
        <path d="M9 37V9H37M143 9H171V37" />
        <circle cx="90" cy="39" r="21" />
        <path d="M72 61 Q90 69 108 61 L129 72 151 139 M108 146 L115 84 M72 146 L65 84 M72 61 L51 72 29 139" />
        {full && (
          <path d="M72 146L55 279H72L90 177L108 279H125L108 146 M9 263V291H37M143 291H171V263" />
        )}
      </svg>
      {!!countdown && <b>{countdown}</b>}
    </div>
  )
}
