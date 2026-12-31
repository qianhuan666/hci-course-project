import { useEffect, useState } from 'react'
import { useApp } from '../../app/state'
import { prefersQuiet } from '../../domain/selectors'
export function useAudio(cue: string, wind: boolean) {
  const { services, state, place } = useApp()
  const [voice, select] = useState<SpeechSynthesisVoice>()
  const [issue, warn] = useState('')
  const quiet =
    place === 'library' ||
    prefersQuiet(state, place, services.clock.now()) ||
    (state.windDowns[0]?.quietUntil ?? 0) > services.clock.now()
  useEffect(() => {
    const api = window.speechSynthesis
    if (!api) return
    const load = () => select(api.getVoices().find((v) => v.localService && /^zh/i.test(v.lang)))
    load()
    api.addEventListener?.('voiceschanged', load)
    return () => api.removeEventListener?.('voiceschanged', load)
  }, [])
  useEffect(() => {
    if (!cue || !voice || quiet || document.hidden) return
    const text = new SpeechSynthesisUtterance(cue)
    text.voice = voice
    text.lang = voice.lang
    text.onerror = (e) => {
      if (!['canceled', 'interrupted'].includes(e.error)) warn('语音暂不可用，请看文字提示。')
    }
    window.speechSynthesis.speak(text)
    return () => {
      window.speechSynthesis.cancel()
    }
  }, [cue, voice, quiet])
  const playing = !!state.sound
  useEffect(() => {
    if (!wind || quiet || playing) return
    const player = services.sound()
    void player.play(
      {
        scene: '风声',
        muted: false,
        volume: 20,
        fade: 0,
        until: services.clock.now() + 600000,
        preview: false,
      },
      () => services.clock.now(),
      (s) => {
        if (s === 'blocked') warn('当前设备未允许声音。')
      },
    )
    return () => {
      player.stop()
      player.dispose()
    }
  }, [services, wind, quiet, playing])
  return { quiet, voice: !!voice, issue, playing }
}
