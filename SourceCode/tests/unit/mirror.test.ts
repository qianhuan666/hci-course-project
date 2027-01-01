import { expect, it } from 'vitest'
import { at, scenario } from '../fixtures/scenario'
import { snapshotSchema } from '../../src/domain/model'
import { mirrorPose } from '../../src/domain/mirror'
it('补记球类、跑步和自由运动，阻止时间重叠', () => {
  const ctx = scenario()
  for (const [i, kind] of (['ball', 'run', 'other'] as const).entries()) {
    const event = {
      type: 'logSport' as const,
      kind,
      name: kind === 'ball' ? ' 羽毛球 ' : '',
      start: at('1' + i + ':00'),
      end: at('1' + i + ':10'),
    }
    ctx.send(event)
    ctx.send({ ...event, kind: 'other' })
  }
  const rows = snapshotSchema.parse(ctx.state).activities
  expect(rows.map((r) => r.kind)).toEqual(['other', 'run', 'ball'])
  expect(rows[2]).toMatchObject({ name: '羽毛球', actualSec: 600, source: 'manual' })
})
it('肩肘腕镜像跟随，任一关节不可靠就暂停', () => {
  const points = Array.from({ length: 17 }, () => ({ x: 0.5, y: 0.4, visibility: 1 }))
  for (let j = 0; j < 3; j++) {
    points[11 + j * 2]!.x = 0.65 + j * 0.1
    points[12 + j * 2]!.x = 0.35 - j * 0.1
    points[11 + j * 2]!.y -= j * 0.1
  }
  const pose = mirrorPose(points, 4 / 3)!
  expect(pose.left.wrist.y).toBeLessThan(pose.left.elbow.y)
  expect(pose.right.wrist.x).toBeGreaterThan(pose.right.elbow.x)
  points[16]!.visibility = 0.1
  expect(mirrorPose(points, 4 / 3)).toBeUndefined()
  expect(mirrorPose([], 1)).toBeUndefined()
})
