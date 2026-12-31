import { courses, type Options } from '../../domain/campusCourses'
import { paths, places, type Module } from '../../domain/campusSession'
import css from './Grove.module.css'
export function Choices<T extends string | number>({
  label,
  value,
  change,
  items,
}: {
  label: string
  value: T
  change: (v: T) => void
  items: [T, string][]
}) {
  return (
    <div role="group" aria-label={label} className={css.choices}>
      {items.map(([v, t]) => (
        <button key={v} className="secondary" aria-pressed={value === v} onClick={() => change(v)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function OptionsPanel({
  type,
  o,
  patch,
}: {
  type: Module
  o: Options
  patch: (opt: Partial<Options>) => void
}) {
  const breathing = type === 'breathe'
  return (
    <>
      {type === 'walk' && (
        <>
          <label>
            漫步路线
            <select value={o.route} onChange={(e) => patch({ route: e.target.value })}>
              {paths.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.length} m
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="漫步目标"
            value={Number(!!o.destination)}
            items={[
              [0, '按时间'],
              [1, '走到终点'],
            ]}
            change={(v) => patch({ destination: !!v })}
          />
        </>
      )}
      {type === 'stretch' ? (
        <label>
          选择课程
          <select value={o.course} onChange={(e) => patch({ course: e.target.value })}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.min} 分钟
              </option>
            ))}
          </select>
        </label>
      ) : (
        !o.destination && (
          <Choices
            label="计划时长"
            value={o.minutes}
            change={(minutes) => patch({ minutes })}
            items={[
              ...(breathing && o.cycle ? [[0, '五轮'] as [number, string]] : []),
              [1, '1 分钟'],
              [3, '3 分钟'],
              [5, '5 分钟'],
            ]}
          />
        )
      )}
      {(type === 'stretch' || type === 'wake') && (
        <div className={css.choices}>
          <Choices
            label="姿势"
            value={Number(o.seated)}
            change={(v) => patch({ seated: !!v })}
            items={[
              [1, '坐姿'],
              [0, '站姿'],
            ]}
          />
          <button
            className="secondary"
            aria-pressed={o.small}
            onClick={() => patch({ small: !o.small })}
          >
            小空间
          </button>
        </div>
      )}
      {breathing && (
        <>
          <Choices
            label="呼吸节奏"
            value={o.cycle}
            change={(cycle) => patch({ cycle, minutes: !cycle && !o.minutes ? 1 : o.minutes })}
            items={[
              [5, '吸 2 呼 3'],
              [7, '吸 3 呼 4'],
              [9, '吸 4 呼 5'],
              [0, '自然呼吸'],
            ]}
          />
          <Choices
            label="雪景"
            value={o.spot}
            change={(spot) => patch({ spot })}
            items={[1, 2, 4].map((v) => [v, places[v]!])}
          />
        </>
      )}
    </>
  )
}
