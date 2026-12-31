import { Leaf } from 'lucide-react'
import type { ChallengePlan } from '../../domain/model'
import styles from './Training.module.css'
import cards from './Explore.module.css'

export function ChallengeSetup({
  plan,
  change,
}: {
  plan: ChallengePlan
  change: (value: ChallengePlan) => void
}) {
  return (
    <>
      <div>
        <h2>点亮几片水杉叶？</h2>
        <div className={cards.filters} role="group" aria-label="目标数量">
          {([4, 6, 10] as const).map((target) => (
            <button
              key={target}
              aria-pressed={plan.target === target}
              onClick={() => change({ ...plan, target })}
            >
              {target} 次
            </button>
          ))}
        </div>
      </div>
      <div>
        <b>每次回位后休息</b>
        <div className={cards.filters} role="group" aria-label="挑战节奏">
          {([1, 3] as const).map((pauseSec) => (
            <button
              key={pauseSec}
              aria-pressed={plan.pauseSec === pauseSec}
              onClick={() => change({ ...plan, pauseSec })}
            >
              {pauseSec === 1 ? '标准 · 1 秒' : '舒缓 · 3 秒'}
            </button>
          ))}
        </div>
      </div>
      <p>
        双手自然放下，稳定入镜后自动倒数 3
        秒。先抬左手，再换右手，触达同侧叶子后放回，另一只手保持放下。
      </p>
    </>
  )
}
export function Leaves({ count, plan }: { count: number; plan: ChallengePlan }) {
  return (
    <div className={styles.trail} role="group" aria-label="水杉叶进度">
      <div className={styles.leaves} aria-hidden="true">
        {Array.from({ length: plan.target }, (_, index) => (
          <Leaf key={index} size={25} fill="currentColor" data-done={index < count} />
        ))}
      </div>
      <span>
        {count} / {plan.target} 片 · 间隔 {plan.pauseSec} 秒
      </span>
    </div>
  )
}
