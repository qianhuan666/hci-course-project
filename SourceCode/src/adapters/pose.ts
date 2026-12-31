import type {
  CounterEvent,
  ExercisePosePort,
  PoseCounterPort,
  PoseCameraPort,
  StretchPosePort,
  CameraFailure,
  VideoExercise,
} from '../ports'
import type { Landmark } from '../domain/posture'
import { StretchRepTracker, type StretchStep, type StretchView } from '../domain/stretchRecognition'
import { ReachTracker, type Side, type Round } from '../domain/reach'
import { ExerciseRepTracker } from '../domain/exerciseRecognition'
import { FrameBudget, LandmarkFilter, ReadyGate, missingPart, regions } from '../domain/framing'
import type { openVision } from './vision'

export class PoseCounter implements PoseCounterPort {
  private tracker: ReachTracker
  private camera: PoseCamera
  constructor(video: HTMLVideoElement, side: Side, round?: Round, practice = false) {
    this.tracker = new ReachTracker(side, round, practice)
    this.camera = new PoseCamera(video, 95)
  }
  restart(practice = false) {
    this.tracker.restart(practice)
  }
  slow() {
    this.tracker.slow()
  }
  start(_id: string, emit: (event: CounterEvent) => void, signal: AbortSignal) {
    let count = 0
    return this.camera.start(
      signal,
      (points, at) => {
        const view = this.tracker.update(points, at)
        if (view.lost) view.hint = missingPart(points, regions.reach)
        emit({ type: 'frame', view })
        if (view.count !== count) {
          count = view.count
          emit({ type: 'sample', count, source: 'pose' })
        }
      },
      (state) => emit({ type: 'status', state }),
      () => emit({ type: 'status', state: 'ready' }),
    )
  }
  stop() {
    this.camera.stop()
  }
}

export class ExercisePoseCounter implements ExercisePosePort {
  private tracker: ExerciseRepTracker
  private camera: PoseCamera

  constructor(
    private video: HTMLVideoElement,
    private exercise: VideoExercise,
  ) {
    this.tracker = new ExerciseRepTracker(exercise)
    this.camera = new PoseCamera(video, 95)
  }

  start(
    signal: AbortSignal,
    onCount: (count: number) => void,
    onStatus: (state: 'ready' | CameraFailure) => void,
    onFrame?: Parameters<ExercisePosePort['start']>[3],
  ) {
    let count: number | undefined
    const gate = new ReadyGate()
    let live = false,
      aspect = 0
    return this.camera.start(
      signal,
      (points, at) => {
        const nextAspect = this.video.videoWidth / (this.video.videoHeight || 1) || 4 / 3
        if (Math.abs(nextAspect - aspect) > 0.05) {
          gate.reset()
          live = false
          this.tracker.restart()
        }
        aspect = nextAspect
        const issue = missingPart(points, regions[this.exercise])
        const ready = !issue && (live || this.tracker.calibrate(points, aspect))
        const countdown = gate.update(ready, at, points[this.exercise === 'squat' ? 23 : 11])
        if (countdown !== 0) {
          if (live && !issue) {
            live = false
            this.tracker.restart()
            gate.reset()
          }
          if (issue) this.tracker.update([], at, aspect)
          onFrame?.(points, {
            valid: !issue,
            phase: 'start',
            count: this.tracker.count,
            countdown,
            hint:
              issue ||
              (countdown
                ? '站稳，' + countdown + ' 秒后开始计数'
                : this.exercise === 'squat'
                  ? '先自然站立，准备校准'
                  : '双臂放下，双脚并拢'),
          })
          return
        }
        live = true
        const view = this.tracker.update(points, at, aspect)
        onFrame?.(points, view)
        if (view.valid && view.count !== count) {
          count = view.count
          onCount(count)
        }
      },
      onStatus,
      () => onStatus('ready'),
    )
  }

  stop() {
    this.camera.stop()
  }
}

export class StretchPoseCounter implements StretchPosePort {
  private tracker = new StretchRepTracker()
  private camera: PoseCamera
  private step: StretchStep = 0
  private gate = new ReadyGate()

  constructor(video: HTMLVideoElement) {
    this.camera = new PoseCamera(video, 95)
  }

  start(
    signal: AbortSignal,
    step: StretchStep,
    onCount: (count: number, step: StretchStep) => void,
    onFrame: (view: StretchView) => void,
    onStatus: (state: 'ready' | CameraFailure) => void,
  ) {
    this.step = step
    return this.camera.start(
      signal,
      (points, at) => {
        const required = [regions.shrug, regions.spread, regions.turn][this.step]!
        const issue = missingPart(points, required, 0.45)
        const aligned = !issue && Math.abs(points[11]!.x - points[12]!.x) >= 0.08
        const countdown = this.gate.update(aligned, at, points[11])
        if (countdown !== 0) {
          this.tracker.update([], at, this.step)
          onFrame({
            count: this.trackerCount,
            valid: aligned,
            countdown,
            hint:
              issue ||
              (countdown ? '保持放松，' + countdown + ' 秒后开始' : '请靠近一点，正对镜头'),
            tracked: [],
          })
          return
        }
        const view = this.tracker.update(points, at, this.step)
        onFrame(view)
        if (view.count !== this.trackerCount) {
          this.trackerCount = view.count
          onCount(view.count, this.step)
        }
      },
      onStatus,
      () => onStatus('ready'),
    )
  }

  private trackerCount = 0

  setStep(step: StretchStep) {
    if (step === this.step) return
    this.step = step
    this.gate.reset()
    this.tracker = new StretchRepTracker()
    this.trackerCount = 0
  }

  stop() {
    this.camera.stop()
  }
}

// One stream per explicit start. Both features release tracks on abort,
// including when permission arrives after the user has left the page.
export class PoseCamera implements PoseCameraPort {
  private stream?: MediaStream
  private model?: Awaited<ReturnType<typeof openVision>>
  private frame = 0
  private timeout = 0
  private stopped = false
  constructor(
    private video: HTMLVideoElement,
    private interval: number,
  ) {}
  async start(
    signal: AbortSignal,
    frame: (points: readonly Landmark[], at: number) => void,
    failure: (reason: CameraFailure) => void,
    ready?: () => void,
  ) {
    if (this.stopped || signal.aborted) return
    signal.addEventListener('abort', () => this.stop(), { once: true })
    let loading = false
    const fail = (error?: unknown) => {
      if (this.stopped) return
      this.stop()
      failure(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'denied'
          : loading
            ? 'model'
            : 'unavailable',
      )
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) return fail()
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      if (this.stopped) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      stream.getVideoTracks().forEach((t) => t.addEventListener('ended', fail, { once: true }))
      this.timeout = window.setTimeout(fail, 30000)
      this.video.srcObject = stream
      await this.video.play()
      if (this.stopped) return
      loading = true
      const { openVision } = await import('./vision')
      if (this.stopped) return
      const model = await openVision()
      if (this.stopped) {
        model.close()
        return
      }
      loading = false
      this.model = model
      const filter = new LandmarkFilter()
      const budget = new FrameBudget(this.interval)
      window.clearTimeout(this.timeout)
      ready?.()
      let previous = -1,
        last = -Infinity,
        lastSeen = performance.now()
      const tick = (now: number) => {
        if (this.stopped) return
        try {
          if (
            this.video.readyState >= 2 &&
            now - last >= budget.interval &&
            this.video.currentTime !== previous
          ) {
            previous = this.video.currentTime
            last = lastSeen = now
            const begin = performance.now()
            const points = model.detect(this.video, now)
            const width = budget.sample(performance.now() - begin)
            const track = stream.getVideoTracks()[0]
            if (width && track?.applyConstraints)
              void track
                .applyConstraints({ width: { ideal: width }, height: { ideal: width * 0.75 } })
                .catch(() => {})
            frame(filter.update(points, now), now)
          } else if (now - lastSeen > 4000) return fail()
          else if (now - lastSeen > 750 && now - last >= 200) {
            last = now
            frame([], now)
          }
        } catch (error) {
          return fail(error)
        }
        if (!this.stopped) this.frame = requestAnimationFrame(tick)
      }
      this.frame = requestAnimationFrame(tick)
    } catch (error) {
      fail(error)
    }
  }
  stop() {
    if (this.stopped) return
    this.stopped = true
    cancelAnimationFrame(this.frame)
    window.clearTimeout(this.timeout)
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.video.srcObject === this.stream) this.video.srcObject = null
    this.stream = undefined
    this.model?.close()
    this.model = undefined
  }
}
