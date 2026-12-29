import { describe, it, expect } from 'vitest'
import { createStorage, createDefaultSave, SAVE_KEY, SAVE_VERSION } from '../app/core/storage.js'

function memoryBackend(initial = {}) {
  const data = { ...initial }
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value } }
}

describe('Spielstand', () => {
  it('liefert ohne Browser-Speicher einen frischen Stand und bricht nicht ab', () => {
    const storage = createStorage(null)
    expect(storage.load()).toEqual({ save: createDefaultSave(), problem: 'unavailable' })
    expect(storage.write(createDefaultSave())).toBe(false)
  })

  it('schreibt alles unter einen einzigen Schlüssel mit Versionsnummer', () => {
    const backend = memoryBackend()
    const storage = createStorage(backend)
    const save = createDefaultSave()
    save.xp = 1234
    expect(storage.write(save)).toBe(true)
    expect(Object.keys(backend.data)).toEqual([SAVE_KEY])
    expect(JSON.parse(backend.data[SAVE_KEY]).version).toBe(SAVE_VERSION)
    expect(storage.load()).toEqual({ save, problem: null })
  })

  it('übersteht beschädigte Daten', () => {
    for (const broken of ['{kaputt', '42', '{"version":"x"}', 'null']) {
      const storage = createStorage(memoryBackend({ [SAVE_KEY]: broken }))
      expect(storage.load()).toEqual({ save: createDefaultSave(), problem: 'corrupt' })
    }
  })

  it('fängt Fehler beim Lesen und Schreiben ab', () => {
    const failing = {
      getItem() { throw new Error('gesperrt') },
      setItem() { throw new Error('Speicher voll') },
    }
    const storage = createStorage(failing)
    expect(storage.load().problem).toBe('unavailable')
    expect(storage.write(createDefaultSave())).toBe(false)
  })

  it('ergänzt beim Laden Felder, die ein älterer Stand noch nicht kennt', () => {
    const old = { version: 1, xp: 50, settings: { speechRate: 2 } }
    const { save } = createStorage(memoryBackend({ [SAVE_KEY]: JSON.stringify(old) })).load()
    expect(save.xp).toBe(50)
    expect(save.settings.speechRate).toBe(2)
    expect(save.settings.soundVolume).toBe(createDefaultSave().settings.soundVolume)
    expect(save.learner.keys).toEqual({})
  })

  it('exportiert und importiert verlustfrei und weist Fremddateien ab', () => {
    const storage = createStorage(memoryBackend())
    const save = createDefaultSave()
    save.records.s1l1 = { score: 900, grade: 'A', date: '2026-01-01' }
    expect(storage.importText(storage.exportText(save))).toEqual(save)
    expect(() => storage.importText('{"irgendwas":true}')).toThrow()
    expect(() => storage.importText('kein json')).toThrow()
  })
})
