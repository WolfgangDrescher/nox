import { describe, expect, it } from 'vitest'
import { createDefaultSave, migrateSave } from '../app/core/storage.js'
import { recordRun, summarize } from '../app/core/stats.js'

const result = { score: 100, grade: 'B', hits: 30, errors: 10, targets: 8, cleanTargets: 4, collapses: 1, bestMultiplier: 3 }
const options = { levels: [{ id: 'm1', name: 'Nachtschicht' }], chars: ['f', 'j', 'd'], today: '2026-03-10' }

describe('Statistik', () => {
  it('zählt abgeschlossene Durchgänge zusammen', () => {
    const save = createDefaultSave()
    recordRun(save, 'm1', result, '2026-03-10')
    recordRun(save, 'm1', { ...result, bestMultiplier: 2 }, '2026-03-10')
    const summary = summarize(save, options)
    expect(summary.runs).toBe(2)
    expect(summary.accuracy).toBe(0.75)
    expect(summary.cleanShare).toBe(0.5)
    expect(summary.bestMultiplier).toBe(3)
    expect(summary.levels[0].runs).toBe(2)
    expect(summary.recentRuns[0]).toMatchObject({ name: 'Nachtschicht', grade: 'B', accuracy: 0.75 })
  })

  it('behält nur die letzten 100 Durchgänge', () => {
    const save = createDefaultSave()
    for (let i = 0; i < 120; i++) recordRun(save, 'm1', { ...result, score: i }, '2026-03-10')
    expect(save.history).toHaveLength(100)
    expect(save.history.at(-1).score).toBe(119)
  })

  it('zeigt ohne Daten Striche statt Zahlen', () => {
    const summary = summarize(createDefaultSave(), options)
    expect(summary.accuracy).toBeNull()
    expect(summary.strokesPerMinute).toBeNull()
    expect(summary.keys).toEqual([])
    expect(summary.days).toHaveLength(14)
  })

  it('zählt Spieltage in Folge, auch wenn heute noch fehlt', () => {
    const save = createDefaultSave()
    save.playtime = { '2026-03-09': 600, '2026-03-08': 300, '2026-03-06': 300 }
    const summary = summarize(save, options)
    expect(summary.streak).toBe(2)
    expect(summary.playSeconds).toBe(1200)
    expect(summary.days.at(-2)).toEqual({ date: '2026-03-09', seconds: 600 })
  })

  it('ordnet Tasten nach Schwäche und rechnet das Tempo aus den Übergängen', () => {
    const save = createDefaultSave()
    save.learner.keys = { f: { samples: 10, accuracy: 0.9, reactionMs: 500 }, j: { samples: 10, accuracy: 0.6, reactionMs: 700 } }
    save.learner.pairs = { fj: { samples: 5, intervalMs: 400 }, jf: { samples: 5, intervalMs: 200 }, fd: { samples: 1, intervalMs: 900 } }
    const summary = summarize(save, options)
    expect(summary.keys.map((key) => key.char)).toEqual(['j', 'f'])
    expect(summary.meanReactionMs).toBe(600)
    expect(summary.slowestPairs[0]).toMatchObject({ from: 'f', to: 'j' })
    expect(summary.slowestPairs).toHaveLength(2)
    expect(summary.strokesPerMinute).toBe(Math.round(60000 / ((5 * 400 + 5 * 200 + 900) / 11)))
  })

  it('ergänzt alte Spielstände um die Statistik', () => {
    const save = migrateSave({ version: 1, xp: 50 })
    expect(save.stats.runs).toBe(0)
    expect(save.history).toEqual([])
  })
})
