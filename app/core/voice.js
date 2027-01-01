// Spielstimme: aufgenommene Clips, wo es sie gibt, sonst die Sprachausgabe des Browsers
// (nur lokal installierte deutsche Stimmen).
// speak() löst mit 'end' (ausgesprochen) oder 'cut' (abgeschnitten) auf.

import { clipKey, splitSentences, spokenForms } from './clips.js'

const SILENT_MS = 250
const LATENCY_SMOOTHING = 0.3

export function createVoice({ synth, Utterance, clips = null, clock = () => performance.now() }) {
  const settings = { voiceURI: null, speechRate: 1.2, clipRate: 1, speechVolume: 1, voiceSource: null }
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
    cut.finish?.('cut')
    cut.clip?.stop()
    synth?.cancel()
  }

  function speakWithBrowser(text, character, entry) {
    const voice = chosenVoice()
    // Ohne Stimme läuft das Spiel stumm weiter, statt an einer Ansage hängen zu bleiben
    if (!voice) {
      entry.timer = setTimeout(() => entry.finish?.('end'), SILENT_MS)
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
    utterance.onend = () => entry.finish?.('end')
    utterance.onerror = () => entry.finish?.('cut')
    // Falls der Browser kein Ende meldet
    entry.timer = setTimeout(() => entry.finish?.('end'), 5000 + (text.length * 250) / settings.speechRate)
    entry.utterance = utterance
    synth.speak(utterance)
  }

  // Ein Clip für den ganzen Text, sonst einer je Satz; null, wenn einer fehlt
  function clipsFor(text, character) {
    if (settings.voiceSource === 'system' || !clips) return null
    const keyOf = (part) => spokenForms(part).map((form) => clipKey(character?.name, form)).find((key) => clips.has(key))
    const candidates = [[text], splitSentences(text)].map((parts) => parts.map(keyOf))
    return candidates.find((keys) => keys.every(Boolean)) ?? null
  }

  // Lädt ein Clip nicht, spricht die Browser-Stimme den Rest
  function playClips(parts, character, entry) {
    const [part, ...rest] = parts
    entry.clip = clips.play(part, { rate: settings.clipRate, volume: settings.speechVolume })
    entry.clip.done.then((reason) => {
      if (!entry.finish) return
      entry.clip = null
      if (reason === 'failed') return speakWithBrowser(entry.rest(parts.length), character, entry)
      if (reason === 'end' && rest.length) return playClips(rest, character, entry)
      entry.finish(reason)
    })
  }

  // character: { name, pitch, rate } ist eine andere Figur; pitch und rate verstellen nur die Browser-Stimme
  function speak(text, character = null) {
    cancel()
    return new Promise((resolve) => {
      const entry = { finish: null, utterance: null, clip: null, timer: null }
      entry.finish = (reason) => {
        entry.finish = null
        clearTimeout(entry.timer)
        if (current === entry) current = null
        resolve(reason)
      }
      current = entry

      const parts = clipsFor(text, character)
      // Fällt ein Clip aus, liest die Browser-Stimme die noch fehlenden Sätze
      entry.rest = (left) => (left === parts.length ? text : splitSentences(text).slice(-left).join(' '))
      if (parts) playClips(parts, character, entry)
      else speakWithBrowser(text, character, entry)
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
