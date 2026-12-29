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
      expect(storage.load()).toEqual({ save: { ...createDefaultSave(), unreadable: broken }, problem: 'corrupt' })
    }
  })

  it('bewahrt einen unlesbaren Stand im neuen auf, auch über das nächste Speichern hinweg', () => {
    const backend = memoryBackend({ [SAVE_KEY]: '{kaputt' })
    const storage = createStorage(backend)
    storage.write(storage.load().save)
    expect(storage.load()).toMatchObject({ problem: null, save: { unreadable: '{kaputt' } })
  })

  it('rettet aus einem teilweise kaputten Stand alles, was noch stimmt', () => {
    const damaged = {
      version: 1,
      xp: 'viel',
      settings: { speechRate: 'schnell', soundVolume: 0.3, swapSides: true },
      progress: 'fertig',
      records: { s1l1: { score: 900, grade: 'A', date: '2026-01-01' }, s1l2: { score: 'x' }, s1l3: null },
      playtime: { '2026-01-01': 600, '2026-01-02': 'lang' },
      history: [{ date: '2026-01-01', level: 's1l1', score: 900, grade: 'A' }, 'Unsinn', { score: 1 }],
      learner: { keys: { f: { samples: 12, accuracy: 0.9 }, j: 7, k: { samples: 'x', accuracy: 1 } }, pairs: [], difficulty: 3 },
      stats: { runs: 4, hits: null },
      flags: { checked: true, kaputt: { a: 1 } },
    }
    const { save, problem } = createStorage(memoryBackend({ [SAVE_KEY]: JSON.stringify(damaged) })).load()
    const fresh = createDefaultSave()
    expect(problem).toBeNull()
    expect(save.xp).toBe(0)
    expect(save.settings).toEqual({ ...fresh.settings, soundVolume: 0.3, swapSides: true })
    expect(save.progress).toEqual(fresh.progress)
    expect(save.records).toEqual({ s1l1: { score: 900, grade: 'A', date: '2026-01-01' } })
    expect(save.playtime).toEqual({ '2026-01-01': 600 })
    expect(save.history).toEqual([{ date: '2026-01-01', level: 's1l1', score: 900, grade: 'A', accuracy: null }])
    expect(save.learner).toEqual({ ...fresh.learner, keys: { f: { samples: 12, accuracy: 0.9, reactionMs: null, introduced: false } }, difficulty: 3 })
    expect(save.stats).toEqual({ ...fresh.stats, runs: 4 })
    expect(save.flags).toEqual({ checked: true })
  })

  it('liest Stände ohne Versionsnummer und aus einer neueren Version', () => {
    const load = (data) => createStorage(memoryBackend({ [SAVE_KEY]: JSON.stringify(data) })).load()
    expect(load({ xp: 70 })).toMatchObject({ problem: null, save: { version: SAVE_VERSION, xp: 70 } })
    const newer = load({ version: SAVE_VERSION + 3, xp: 70, kommtNoch: { a: 1 }, settings: { neu: 'x' } })
    expect(newer).toMatchObject({ problem: null, save: { version: SAVE_VERSION + 3, xp: 70, kommtNoch: { a: 1 }, settings: { neu: 'x', speechRate: 1.2 } } })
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
