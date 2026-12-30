import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { useApp, useNow } from '../app/state'
import { prefersQuiet } from '../domain/selectors'
import css from './Coach.module.css'

export function CoachCue({ cue, count = 0 }: { cue: string; count?: number }) {
  const { place, state } = useApp()
  const now = useNow()
  const quiet =
    place === 'library' ||
    prefersQuiet(state, place, now) ||
    (state.windDowns[0]?.quietUntil ?? 0) > now
  const [enabled, set] = useState(false)
  const [voice, select] = useState<SpeechSynthesisVoice>()
  const [error, fail] = useState(false)
  const last = useRef({ at: -Infinity, text: '', count: 0 })
  useEffect(() => {
    const api = window.speechSynthesis
    if (!api || !window.SpeechSynthesisUtterance) return
    const refresh = () => select(api.getVoices().find((v) => v.localService && /^zh/i.test(v.lang)))
    refresh()
    api.addEventListener?.('voiceschanged', refresh)
    return () => api.removeEventListener?.('voiceschanged', refresh)
  }, [])
  const speaking = enabled && !quiet && !!voice && !error
  useEffect(() => {
    if (!speaking) return
    return () => window.speechSynthesis.cancel()
  }, [speaking])
  useEffect(() => {
    if (quiet) set(false)
    if (!speaking || !voice || document.hidden) return
    const milestone = count > 0 && count % 5 === 0 && last.current.count !== count
    const text = milestone ? '已完成' + count + '次，要不要休息一下？' : cue
    if (
      !text ||
      text === last.current.text ||
      (!milestone && performance.now() - last.current.at < 3600)
    )
      return
    last.current = { text, at: performance.now(), count }
    const speech = new SpeechSynthesisUtterance(text)
    speech.voice = voice
    speech.lang = voice.lang
    speech.onerror = (e) => {
      if (!['canceled', 'interrupted'].includes(e.error)) fail(true)
    }
    if (milestone) window.speechSynthesis.cancel()
    window.speechSynthesis.speak(speech)
  }, [cue, count, voice, quiet, speaking])
  const label = quiet
    ? '安静场景 · 仅文字'
    : error || !voice
      ? '无本地中文语音 · 仅文字'
      : speaking
        ? '关闭语音指导'
        : '开启语音指导'
  return (
    <button
      className={css.voice}
      type="button"
      aria-label={label}
      title={label}
      disabled={quiet || !voice || error}
      aria-pressed={speaking}
      onClick={() => {
        last.current = { text: '', at: -Infinity, count }
        set(!enabled)
      }}
    >
      {speaking ? <Volume2 size={19} /> : <VolumeX size={19} />}
    </button>
  )
}
