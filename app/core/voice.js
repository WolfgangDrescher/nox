// Spielstimme über die Sprachausgabe des Browsers, nur lokal installierte deutsche Stimmen.
// speak() löst mit 'end' (ausgesprochen) oder 'cut' (abgeschnitten) auf.

const SILENT_MS = 250
const LATENCY_SMOOTHING = 0.3

export function createVoice({ synth, Utterance, clock = () => performance.now() }) {
  const settings = { voiceURI: null, speechRate: 1.2, speechVolume: 1 }
  let current = null
  let latencyMs = null

  function germanVoices() {
    if (!synth) return []
    return synth.getVoices().filter((voice) => voice.localService && voice.lang.toLowerCase().startsWith('de'))
  }

  function chosenVoice() {
    const voices = germanVoices()
    return voices.find((voice) => voice.voiceURI === settings.voiceURI) ?? voices[0] ?? null
  }

  function cancel() {
    if (!current) return
    const cut = current
    current = null
    cut.finish('cut')
    synth?.cancel()
  }

  // character: { pitch, rate } verstellt die Stimme für eine andere Figur
  function speak(text, character = null) {
    cancel()
    return new Promise((resolve) => {
      const voice = chosenVoice()
      const entry = { finish: null, utterance: null }
      let timer = null
      entry.finish = (reason) => {
        if (!entry.finish) return
        entry.finish = null
        clearTimeout(timer)
        if (current === entry) current = null
        resolve(reason)
      }
      current = entry
      const finish = (reason) => entry.finish?.(reason)

      // Ohne Stimme läuft das Spiel stumm weiter, statt an einer Ansage hängen zu bleiben
      if (!voice) {
        timer = setTimeout(() => finish('end'), SILENT_MS)
        return
      }
      const utterance = new Utterance(text)
      const spokenAt = clock()
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = settings.speechRate * (character?.rate ?? 1)
      utterance.pitch = character?.pitch ?? 1
      utterance.volume = settings.speechVolume
      utterance.onstart = () => {
        const delay = clock() - spokenAt
        latencyMs = latencyMs === null ? delay : latencyMs + LATENCY_SMOOTHING * (delay - latencyMs)
      }
      utterance.onend = () => finish('end')
      utterance.onerror = () => finish('cut')
      // Falls der Browser kein Ende meldet
      timer = setTimeout(() => finish('end'), 5000 + (text.length * 250) / settings.speechRate)
      entry.utterance = utterance
      synth.speak(utterance)
    })
  }

  return {
    germanVoices,
    chosenVoice,
    speak,
    cancel,
    configure: (values) => Object.assign(settings, values),
    latencyMs: () => (latencyMs === null ? null : Math.round(latencyMs)),
  }
}
