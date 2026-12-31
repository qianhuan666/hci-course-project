import { Link } from 'react-router-dom'
import {
  Footprints,
  GraduationCap,
  Gamepad2,
  Sprout,
  Check,
  ChevronRight,
  ScanLine,
  PlayCircle,
  Hand,
  Trees,
  Leaf,
  Apple,
  Music2,
  PersonStanding,
  Camera,
  Timer,
  type LucideIcon,
} from 'lucide-react'
import { lessons, routines, type Routine } from '../../domain/studio'
import { phoneSteps } from './MoveSession'
import { AvatarArt } from '../../ui/common'
import css from './MoveCatalog.module.css'

const games = {
  leaves: [Leaf, '跟着叶子，左右抬手'],
  fruit: [Apple, '左右侧移，接住果实'],
  copy: [PersonStanding, '看杉团出题，照着做'],
  beat: [Music2, '跟着节拍动，三档速度'],
} satisfies Partial<Record<Routine, [LucideIcon, string]>>
type Game = keyof typeof games
const gameIds = routines.filter((k): k is Game => k in games)
const campusIds = routines.filter((k) => !(k in games))
export const scenes = [...new Set(campusIds.map((k) => lessons[k][1]))]
const coaching = [
  ['杉团分身', '你动，杉团跟着动', '手动或相机', '/move/mirror', ScanLine],
  ['动作示范', '分步看，跟着试一次', '观看无需相机', '/move/reach?mode=lesson', PlayCircle],
  ['抬手触达', '自选左右手，自由计次', '相机或手机感应', '/move/reach', Hand],
  ['水杉林挑战', '左右交替，完成目标次数', '相机互动', '/move/reach?mode=challenge', Trees],
] as const
const categories = [
  ['regular', '常规运动', Footprints],
  ['campus', '校园轻运动', GraduationCap],
  ['games', '趣味体感', Gamepad2],
  ['coach', '杉团陪练', Sprout],
] as const
export type Category = (typeof categories)[number][0]
export function Categories({
  selected,
  select,
  regularCount,
}: {
  selected: Category
  select: (key: Category) => void
  regularCount: number
}) {
  const counts = {
    regular: regularCount + ' 项',
    campus: campusIds.length + ' 个动作',
    games: gameIds.length + ' 个游戏',
    coach: coaching.length + ' 种体验',
  }
  return (
    <div className={css.tabs} role="group" aria-label="运动分类">
      {categories.map(([key, title, Icon]) => (
        <button
          key={key}
          data-type={key}
          type="button"
          aria-pressed={key === selected}
          onClick={(event) => {
            if (selected === key) return
            select(key)
            const tabs = event.currentTarget.parentElement
            if (tabs && window.matchMedia('(max-width: 900px), (max-height: 740px)').matches) {
              requestAnimationFrame(() => {
                if (tabs.isConnected) tabs.scrollIntoView({ block: 'start', behavior: 'instant' })
              })
            }
          }}
        >
          <i>
            <Icon size={24} />
          </i>
          <span>
            {title}
            <small>{counts[key]}</small>
          </span>
          {key === selected && <Check size={16} strokeWidth={3} />}
        </button>
      ))}
    </div>
  )
}

function GameArt({ id }: { id: Game }) {
  const Icon = games[id][0]
  return (
    <div className={css.art} data-game={id} aria-hidden="true">
      <svg viewBox="0 0 200 90" preserveAspectRatio="xMidYMax slice">
        <circle cx="144" cy="26" r="13" fill="#fff6cc" />
        <path d="M0 56Q46 29 100 55T200 42V90H0" fill="currentColor" opacity=".22" />
        <path d="M0 75Q50 42 102 69T200 56V90H0" fill="currentColor" opacity=".48" />
        {id === 'leaves' || id === 'fruit' ? (
          <g fill="currentColor">
            {[10, 30, 171, 190].map((x, i) => (
              <g key={x} transform={'translate(' + x + ' ' + (i % 2 ? 22 : 10) + ')'}>
                <path d="M0 28V58" stroke="currentColor" strokeWidth="4" />
                {id === 'leaves' ? (
                  <path d="M0 0L-15 33H-9L-19 46H19L9 33H15Z" />
                ) : (
                  <>
                    <circle cy="22" r="22" />
                    <circle cx="-6" cy="19" r="4" fill="#ff9663" />
                    <circle cx="9" cy="30" r="4" fill="#ffc46a" />
                  </>
                )}
              </g>
            ))}
          </g>
        ) : (
          <path
            d="M8 53v-8m8 22V30m8 29V40m8 12v-9m136 3v9m8-20v28m8-37v45m8-29v13"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="4"
          />
        )}
      </svg>
      <div>
        <AvatarArt pose="move" />
      </div>
      <Icon size={22} />
      <Icon size={16} />
    </div>
  )
}

export function Catalog({
  category,
  scene: filter,
  setScene,
}: {
  category: Exclude<Category, 'regular'>
  scene: string
  setScene: (scene: string) => void
}) {
  const title = categories.find(([key]) => key === category)![1]
  return (
    <section className={css.panel} aria-label={title}>
      <header>
        <h2>{title}</h2>
        {category !== 'coach' && (
          <Link to="/move/studio">
            体感练习室 <ChevronRight size={15} />
          </Link>
        )}
      </header>
      {category === 'campus' ? (
        <>
          <Link className={css.tour} to="/study/wake" state={{ from: '/move' }}>
            校园唤醒 · 按时长组合 <ChevronRight size={16} />
          </Link>
          <div className={css.filters} role="group" aria-label="动作场景">
            {['全部', ...scenes].map((s) => (
              <button type="button" key={s} aria-pressed={filter === s} onClick={() => setScene(s)}>
                {s}
              </button>
            ))}
          </div>
          {scenes
            .filter((s) => filter === '全部' || s === filter)
            .map((scene) => (
              <section key={scene} className={css.scene}>
                <h3>
                  {scene}{' '}
                  <small>{campusIds.filter((id) => lessons[id][1] === scene).length} 个动作</small>
                </h3>
                <div className={css.lessons}>
                  {campusIds
                    .filter((k) => lessons[k][1] === scene)
                    .map((id) => (
                      <Link key={id} to={'/move/studio?routine=' + id}>
                        {lessons[id][0]}
                        <small>
                          {id === 'heel' ? (
                            <>
                              <Timer />
                              示范 · 仅计时
                            </>
                          ) : (
                            <>
                              <Camera />
                              相机计次
                            </>
                          )}
                        </small>
                      </Link>
                    ))}
                </div>
              </section>
            ))}
        </>
      ) : category === 'games' ? (
        <>
          <p>互动需相机，可先看示范或仅计时。</p>
          <div className={css.tiles}>
            {gameIds.map((id) => (
              <Link key={id} to={'/move/studio?routine=' + id}>
                <GameArt id={id} />
                <b>{lessons[id][0]}</b>
                <small>{games[id][1]}</small>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <>
          <p>先看示范或手动体验，开启相机后可以跟练。</p>
          <div className={css.tiles}>
            {coaching.map(([name, description, method, path, Icon]) => (
              <Link key={path} to={path}>
                <Icon size={28} />
                <b>{name}</b>
                <small>{description}</small>
                <em>{path === '/move/reach' && !phoneSteps() ? '相机或仅计时' : method}</em>
              </Link>
            ))}
          </div>
        </>
      )}
      {category === 'games' && (
        <Link className={css.tour} to="/move/walk-scene">
          体感漫步 · 原地走进校园 <ChevronRight size={16} />
        </Link>
      )}
    </section>
  )
}
