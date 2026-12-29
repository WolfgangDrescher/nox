// Spielt aufgenommene Sprachclips ab. play() löst mit 'end', 'cut' oder 'failed' auf.

export function createClipPlayer({ available, urlOf, Audio }) {
  return {
    has: (key) => key in available,
    play(key, { rate, volume }) {
      const audio = new Audio(urlOf(key))
      let settle = null
      const done = new Promise((resolve) => { settle = resolve })
      audio.playbackRate = rate
      audio.volume = volume
      audio.onended = () => settle('end')
      audio.onerror = () => settle('failed')
      Promise.resolve(audio.play()).catch(() => settle('failed'))
      return {
        done,
        stop() {
          audio.pause()
          settle('cut')
        },
      }
    },
  }
}
