// Spielstand in localStorage: ein Schlüssel, ein JSON-Objekt mit Versionsnummer.
// Tut ohne Browser nichts und fängt alle Speicherfehler ab.

import { createStats } from './stats.js'
import { createLearnerState } from './learner.js'

export const SAVE_KEY = 'nox.save'
export const SAVE_VERSION = 2

// Je Versionssprung eine Funktion: migrations[1] hebt einen Stand von Version 1 auf 2.
// Neue Felder brauchen keinen Sprung, sie kommen beim Lesen aus dem frischen Stand dazu.
const migrations = {
  // Schrott als Guthaben: Wer schon gespielt hat, bekommt seine bisherigen Punkte gutgeschrieben
  1: (save) => ({ ...save, scrap: save.xp, version: 2 }),
}

// Unlesbarer Stand wird bis zu dieser Länge im neuen Stand aufbewahrt
const UNREADABLE_LIMIT = 200_000

export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    settings: { voiceURI: null, speechRate: 1.2, clipRate: 1, speechVolume: 1, soundVolume: 0.8, referencePitch: null, toneMap: null, swapSides: false, voiceSource: null, musicVolume: 0.5 },
    flags: {},
    progress: { done: {}, started: {} },
    records: {},
    xp: 0,
    scrap: 0,
    workshop: { owned: [], active: [] },
    playtime: {},
    stats: createStats(),
    history: [],
    learner: createLearnerState(),
  }
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// Leser geben den Wert zurück, oder undefined, wenn er nicht passt
const amount = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined)
const text = (value) => (typeof value === 'string' ? value : undefined)
const flag = (value) => (typeof value === 'boolean' ? value : undefined)
const plain = (value) => (['boolean', 'number', 'string'].includes(typeof value) ? value : undefined)
const orNull = (read) => (value) => (value === null ? null : read(value))
const isKept = ([, value]) => value !== undefined
const mapOf = (read) => (value) =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, read(entry)]).filter(isKept)) : undefined
const listOf = (read) => (value) => (Array.isArray(value) ? value.map(read).filter((entry) => entry !== undefined) : undefined)

// Unpassende Felder nehmen den Wert aus fallback; fehlt er dort, fällt der ganze Eintrag weg.
// Unbekannte Felder bleiben erhalten.
const record = (fields, fallback = {}) => (value) => {
  if (!isRecord(value) && !Object.keys(fields).every((name) => name in fallback)) return undefined
  const result = { ...(isRecord(value) ? value : {}) }
  for (const [name, read] of Object.entries(fields)) {
    const field = read(result[name])
    if (field === undefined && !(name in fallback)) return undefined
    result[name] = field === undefined ? fallback[name] : field
  }
  return result
}

function saveReader() {
  const fresh = createDefaultSave()
  return record({
    settings: record({
      voiceURI: orNull(text),
      speechRate: amount,
      clipRate: amount,
      speechVolume: amount,
      soundVolume: amount,
      referencePitch: orNull(amount),
      toneMap: orNull(text),
      swapSides: flag,
      voiceSource: orNull(text),
      musicVolume: amount,
    }, fresh.settings),
    flags: mapOf(plain),
    progress: record({ done: mapOf(flag), started: mapOf(flag) }, fresh.progress),
    records: mapOf(record({ score: amount, grade: text, date: text })),
    xp: amount,
    scrap: amount,
    workshop: record({ owned: listOf(text), active: listOf(text) }, fresh.workshop),
    playtime: mapOf(amount),
    stats: record(Object.fromEntries(Object.keys(fresh.stats).map((name) => [name, amount])), fresh.stats),
    history: listOf(record({ date: text, level: text, score: amount, grade: text, accuracy: orNull(amount) }, { accuracy: null })),
    learner: record({
      keys: mapOf(record({ samples: amount, accuracy: amount, reactionMs: orNull(amount), introduced: flag }, { reactionMs: null, introduced: false })),
      pairs: mapOf(record({ samples: amount, intervalMs: amount })),
      difficulty: amount,
      blitzWindowMs: orNull(amount),
    }, fresh.learner),
  }, fresh)
}

// Liest einen Stand jeder Version so vollständig wie möglich: Kaputte Teile fallen einzeln weg, der Rest bleibt
export function migrateSave(data) {
  const known = Object.keys(createDefaultSave())
  if (!isRecord(data) || !known.some((name) => name !== 'version' && name in data)) throw new Error('Kein Spielstand')
  let save = { ...data, version: Number.isInteger(data.version) && data.version >= 1 ? data.version : 1 }
  while (save.version < SAVE_VERSION && migrations[save.version]) save = migrations[save.version](save)
  // Ein Stand aus einer neueren Version behält seine Nummer und seine unbekannten Felder
  return { ...saveReader()(save), version: Math.max(save.version, SAVE_VERSION) }
}

function browserStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function createStorage(backend = browserStorage()) {
  function load() {
    let text = null
    try {
      text = backend?.getItem(SAVE_KEY) ?? null
    } catch {
      return { save: createDefaultSave(), problem: 'unavailable' }
    }
    if (text === null) return { save: createDefaultSave(), problem: backend ? null : 'unavailable' }
    try {
      return { save: migrateSave(JSON.parse(text)), problem: null }
    } catch {
      // Der unlesbare Stand reist im neuen mit, damit ihn das erste Speichern nicht vernichtet
      return { save: { ...createDefaultSave(), unreadable: text.slice(0, UNREADABLE_LIMIT) }, problem: 'corrupt' }
    }
  }

  function write(save) {
    try {
      backend.setItem(SAVE_KEY, JSON.stringify(save))
      return true
    } catch {
      return false
    }
  }

  return {
    load,
    write,
    exportText: (save) => JSON.stringify(save, null, 2),
    importText: (text) => migrateSave(JSON.parse(text)),
  }
}
