// Spielt aufgenommene Sprachclips ab. play() löst mit 'end', 'cut' oder 'failed' auf.

const FADE_IN_MS = 25
const FADE_OUT_MS = 45
const STEP_MS = 5
// timeupdate kommt nur etwa viermal pro Sekunde, das Ausblenden am Ende wird deshalb vorgemerkt
const END_WATCH_MS = 600
const END_MARGIN_MS = 40

export function createClipPlayer({ available, urlOf, Audio, setTimer = setTimeout, clearTimer = clearTimeout }) {
  // Lautstärke in kleinen Stufen: ein Sprung mitten im Ton knackst
  function ramp(audio, target, durationMs, then = () => {}) {
    const from = audio.volume
    const steps = Math.max(1, Math.round(durationMs / STEP_MS))
    let step = 0
    let timer = null
    const tick = () => {
      step += 1
      audio.volume = Math.max(0, Math.min(1, from + ((target - from) * step) / steps))
      if (step < steps) timer = setTimer(tick, STEP_MS)
      else then()
    }
    timer = setTimer(tick, STEP_MS)
    return () => clearTimer(timer)
  }

  return {
    has: (key) => key in available,
    play(key, { rate, volume }) {
      const audio = new Audio(urlOf(key))
      let settle = null
      let cancelRamp = () => {}
      let endTimer = null
      let leaving = false
      const done = new Promise((resolve) => { settle = resolve })
      const fadeOut = (then) => {
        leaving = true
        clearTimer(endTimer)
        cancelRamp()
        cancelRamp = ramp(audio, 0, FADE_OUT_MS, then)
      }

      audio.playbackRate = rate
      audio.volume = 0
      audio.onplaying = () => {
        if (!leaving) cancelRamp = ramp(audio, volume, FADE_IN_MS)
      }
      // Manche Clips enden mitten im Ton
      audio.ontimeupdate = () => {
        const leftMs = ((audio.duration - audio.currentTime) * 1000) / rate
        if (leaving || !(leftMs < END_WATCH_MS)) return
        leaving = true
        endTimer = setTimer(() => fadeOut(), Math.max(0, leftMs - FADE_OUT_MS - END_MARGIN_MS))
      }
      audio.onended = () => settle('end')
      audio.onerror = () => settle('failed')
      Promise.resolve(audio.play()).catch(() => settle('failed'))
      return {
        done,
        stop() {
          fadeOut(() => audio.pause())
          settle('cut')
        },
      }
    },
  }
}
