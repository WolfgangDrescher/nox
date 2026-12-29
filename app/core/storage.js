// Spielstand in localStorage: ein Schlüssel, ein JSON-Objekt mit Versionsnummer.
// Tut ohne Browser nichts und fängt alle Speicherfehler ab.

import { createStats } from './stats.js'
import { createLearnerState } from './learner.js'

export const SAVE_KEY = 'nox.save'
export const SAVE_VERSION = 1

// Je Versionssprung eine Funktion: migrations[1] hebt einen Stand von Version 1 auf 2
const migrations = {}

export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    settings: { voiceURI: null, speechRate: 1.2, clipRate: 1, speechVolume: 1, soundVolume: 0.8, referencePitch: null, toneMap: null, swapSides: false, voiceSource: null },
    flags: {},
    progress: { done: {} },
    records: {},
    xp: 0,
    playtime: {},
    stats: createStats(),
    history: [],
    learner: createLearnerState(),
  }
}

export function migrateSave(data) {
  if (!data || typeof data !== 'object' || !Number.isInteger(data.version) || data.version < 1) {
    throw new Error('Kein gültiger Spielstand')
  }
  let save = data
  while (save.version < SAVE_VERSION) save = migrations[save.version](save)
  const defaults = createDefaultSave()
  return {
    ...defaults,
    ...save,
    settings: { ...defaults.settings, ...save.settings },
    progress: { ...defaults.progress, ...save.progress },
    stats: { ...defaults.stats, ...save.stats },
    learner: { ...defaults.learner, ...save.learner },
  }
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
      return { save: createDefaultSave(), problem: 'corrupt' }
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
