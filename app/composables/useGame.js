// Einziger Übergang zwischen Vue und dem Spielkern. Existiert nur im Browser;
// Audio und Sitzung entstehen erst nach einer Nutzeraktion (unlock).

import { shallowRef, ref } from 'vue'
import layoutData from '~/data/layout.json'
import curriculum from '~/data/curriculum.json'
import mechanics from '~/data/mechanics.json'
import sound from '~/data/sound.json'
import texts from '~/data/story.json'
import { createLayout } from '~/core/layout.js'
import { createStory } from '~/core/story.js'
import { createStorage, createDefaultSave } from '~/core/storage.js'
import { createVoice } from '~/core/voice.js'
import { createClipPlayer } from '~/core/clipPlayer.js'
import voiceClips from '~/data/voice.json'
import { createAudio } from '~/core/audio.js'
import { createSession } from '~/core/session.js'

let game = null

const localDate = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

// Hörprotokoll für automatisierte Durchläufe: aktiv, sobald window.noxLog ein Array ist
function logCalls(label, target, methods) {
  for (const method of methods) {
    const original = target[method]
    target[method] = (...args) => {
      window.noxLog?.push([`${label}.${method}`, ...args])
      return original(...args)
    }
  }
}

function createGame() {
  const layout = createLayout(layoutData)
  const story = createStory(texts, layout)
  const storage = createStorage()
  const loaded = storage.load()
  const clips = createClipPlayer({
    available: voiceClips.clips,
    urlOf: (key) => `${useRuntimeConfig().app.baseURL}voice/${key}.mp3`,
    Audio: window.Audio,
  })
  const voice = createVoice({ synth: window.speechSynthesis, Utterance: window.SpeechSynthesisUtterance, clips })
  logCalls('voice', voice, ['speak', 'cancel'])

  const created = {
    content: { curriculum, mechanics, texts },
    layout,
    story,
    sound,
    storage,
    voice,
    save: loaded.save,
    today: localDate,
    saveProblem: ref(loaded.problem),
    // Zählt bei jeder Speicherung hoch, damit Anzeigen den Spielstand neu lesen
    revision: ref(0),
    live: shallowRef(null),
    audio: null,
    session: null,
    onPauseRequest: null,

    persist() {
      if (!storage.write(created.save)) created.saveProblem.value = 'unavailable'
      created.revision.value += 1
    },

    applySettings() {
      voice.configure(created.save.settings)
      created.audio?.configure(created.save.settings, created.save.workshop.active)
    },

    replaceSave(save) {
      Object.assign(created.save, save)
      created.applySettings()
      created.persist()
    },

    // Löscht Fortschritt, Rekorde und Lernmodell; die Einstellungen bleiben
    resetProgress() {
      created.replaceSave({ ...createDefaultSave(), settings: created.save.settings })
    },

    // Muss aus einem Tastendruck oder Klick heraus aufgerufen werden
    unlock() {
      if (!created.audio) {
        const context = new AudioContext({ latencyHint: 'interactive' })
        created.audio = createAudio(context, sound, layout, { sampleUrl: (file) => `${useRuntimeConfig().app.baseURL}sfx/${file}` })
        logCalls('audio', created.audio, ['keyTone', 'sfx', 'signal'])
        created.session = createSession({
          content: created.content,
          layout,
          story,
          save: created.save,
          audio: created.audio,
          voice,
          persist: created.persist,
          now: () => performance.now(),
          rng: Math.random,
          today: localDate,
          onChange: (view) => { created.live.value = view },
          onPauseRequest: () => created.onPauseRequest?.(),
        })
      }
      created.audio.resume()
      created.applySettings()
    },
  }
  created.applySettings()
  return created
}

export function useGame() {
  if (import.meta.server) return null
  return (game ??= createGame())
}
