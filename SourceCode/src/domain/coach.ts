export function pace(intervals: readonly number[]) {
  if (intervals.length < 3) return '节奏样本不足'
  const mean = intervals.reduce((a, b) => a + b) / intervals.length
  const range = Math.max(...intervals) - Math.min(...intervals)
  const tail = intervals.slice(-2).reduce((a, b) => a + b) / 2
  if (tail > mean * 1.2) return '最近两次用时较长'
  return range < mean * 0.35 ? '本组节奏较稳定' : '本组节奏有变化'
}
export class Cadence {
  intervals: number[] = []
  private last?: number
  record(at: number) {
    const delta = at - (this.last ?? at)
    if (delta > 0 && delta < 20000) this.intervals = [...this.intervals.slice(-19), delta]
    this.last = at
  }
  interrupt() {
    this.last = undefined
  }
}
export function reviewText(
  action: string,
  seconds: number,
  count: number,
  confirmed: number,
  paceText?: string,
  feeling?: string,
) {
  return [
    action,
    '用时 ' + seconds + ' 秒',
    '完整识别 ' + count + ' 次',
    '本人核对 ' + confirmed + ' 次',
    paceText,
    feeling ? '感受 · ' + feeling : '',
  ]
    .filter(Boolean)
    .join('，')
}
