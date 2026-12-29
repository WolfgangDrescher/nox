import layoutData from '../app/data/layout.json'
import curriculum from '../app/data/curriculum.json'
import mechanics from '../app/data/mechanics.json'
import sound from '../app/data/sound.json'
import texts from '../app/data/story.json'
import { createLayout } from '../app/core/layout.js'
import { createStory } from '../app/core/story.js'
import { createSession } from '../app/core/session.js'
import { createDefaultSave } from '../app/core/storage.js'

export { curriculum, mechanics, sound, texts }
export const content = { curriculum, mechanics, texts }
export const layout = createLayout(layoutData)
export const story = createStory(texts, layout)

export function seededRng(seed = 1) {
  let value = seed
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296
    return value / 4294967296
  }
}

export const keyOf = (char) => ({ kind: 'key', code: layout.codeOf(char), char })
export const ENTER = { kind: 'key', code: 'Enter' }
export const SPACE = { kind: 'key', code: 'Space' }

// Sitzung mit künstlicher Uhr, stummer Technik und einem Protokoll alles Hörbaren.
// Die Stimme "spricht" 300 ms pro Ansage.
export function createTestGame({ save = createDefaultSave(), seed = 1 } = {}) {
  const heard = []
  const views = []
  let time = 0
  let speaking = null
  let pauseRequests = 0

  const audio = {
    keyTone: (char, role, delay = 0) => heard.push({ type: 'tone', char, role, delay }),
    sfx: (name) => heard.push({ type: 'sfx', name }),
    signal: (side) => heard.push({ type: 'signal', side: save.settings.swapSides ? (side === 'left' ? 'right' : 'left') : side }),
    silence() {}, setWorld() {}, startAmbience() {}, stopAmbience() {}, configure() {}, suspend() {}, resume() {},
  }
  const voice = {
    speak(text, character = null) {
      voice.cancel()
      heard.push({ type: 'say', text, character })
      return new Promise((resolve) => { speaking = { resolve, endsAt: time + 300 } })
    },
    cancel() {
      const cut = speaking
      speaking = null
      cut?.resolve('cut')
    },
    latencyMs: () => null,
  }
  const session = createSession({
    content, layout, story, save, audio, voice,
    persist: () => {},
    now: () => time,
    rng: seededRng(seed),
    today: () => '2026-01-01',
    onChange: (view) => views.push(view),
    onPauseRequest: () => { pauseRequests += 1 },
  })

  async function wait(ms) {
    const end = time + ms
    while (time < end) {
      time += 25
      if (speaking && time >= speaking.endsAt) {
        const done = speaking
        speaking = null
        done.resolve('end')
      }
      await Promise.resolve()
      await Promise.resolve()
      session.tick()
    }
  }

  async function press(input, holdMs = 40) {
    session.keyDown(input)
    await wait(holdMs)
    session.keyUp(input.code)
  }

  async function chord(first, second) {
    session.keyDown(first)
    session.keyDown(second)
    await wait(40)
    session.keyUp(first.code)
    session.keyUp(second.code)
  }

  return {
    session, save, heard, views, wait, press, chord,
    advance: (ms) => { time += ms },
    lastView: () => views.at(-1),
    pauseRequests: () => pauseRequests,
    said: () => heard.filter((entry) => entry.type === 'say').map((entry) => entry.text),
  }
}
