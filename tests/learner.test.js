import { describe, it, expect } from 'vitest'
import { seededRng } from './helpers.js'
import * as learn from '../app/core/learner.js'

const practise = (state, char, times, correct = true, reactionMs = 400) => {
  for (let i = 0; i < times; i++) learn.recordKey(state, char, { correct, reactionMs })
}

describe('Lernmodell', () => {
  it('hält unbekannte Tasten für schwach und sichere für stark', () => {
    const state = learn.createLearnerState()
    practise(state, 'f', 30)
    practise(state, 'ö', 30, false)
    expect(learn.keyWeakness(state, 'x')).toBe(1)
    expect(learn.keyWeakness(state, 'f')).toBeLessThan(0.1)
    expect(learn.keyWeakness(state, 'ö')).toBeGreaterThan(0.5)
    expect(learn.weakestKeys(state, 1)).toEqual(['ö'])
  })

  it('wertet langsame Tasten als schwächer', () => {
    const state = learn.createLearnerState()
    practise(state, 'a', 30, true, 350)
    practise(state, 's', 30, true, 1800)
    expect(learn.keyWeakness(state, 's')).toBeGreaterThan(learn.keyWeakness(state, 'a'))
  })

  it('wählt bevorzugt Wörter mit schwachen Tasten', () => {
    const state = learn.createLearnerState()
    for (const char of 'asdfjkl') practise(state, char, 40)
    practise(state, 'ö', 10, false)
    const items = [{ text: 'das' }, { text: 'fall' }, { text: 'öl' }]
    const rng = seededRng(7)
    const picks = Array.from({ length: 300 }, () => learn.pickWord(state, items, { rng }).text)
    expect(picks.filter((text) => text === 'öl').length).toBeGreaterThan(200)
  })

  it('wiederholt kein Wort sofort, solange es Alternativen gibt', () => {
    const state = learn.createLearnerState()
    const items = [{ text: 'das' }, { text: 'als' }]
    const rng = seededRng(3)
    for (let i = 0; i < 50; i++) expect(learn.pickWord(state, items, { rng, avoid: ['das'] }).text).toBe('als')
    expect(learn.pickWord(state, [{ text: 'das' }], { rng, avoid: ['das'] }).text).toBe('das')
  })

  it('bevorzugt Wörter mit gerade eingeführten Tasten', () => {
    const state = learn.createLearnerState()
    for (const char of 'dasl') practise(state, char, 20)
    const items = [{ text: 'das' }, { text: 'als' }]
    const rng = seededRng(5)
    const picks = Array.from({ length: 300 }, () => learn.pickWord(state, items, { rng, prefer: ['l'] }).text)
    expect(picks.filter((text) => text === 'als').length).toBeGreaterThan(190)
  })

  it('merkt sich die Dauer schwieriger Übergänge', () => {
    const state = learn.createLearnerState()
    for (let i = 0; i < 20; i++) {
      learn.recordPair(state, 'a', 's', 200)
      learn.recordPair(state, 'l', 'ö', 1500)
    }
    for (const char of 'aslö') practise(state, char, 30)
    expect(learn.wordWeight(state, 'lö')).toBeGreaterThan(learn.wordWeight(state, 'as'))
  })

  it('gibt die Blitzrunde erst frei, wenn alle Tasten einigermaßen sitzen', () => {
    const state = learn.createLearnerState()
    practise(state, 'f', 20)
    practise(state, 'j', 5)
    expect(learn.isSettled(state, ['f', 'j'])).toBe(false)
    practise(state, 'j', 10)
    expect(learn.isSettled(state, ['f', 'j'])).toBe(true)
    practise(state, 'j', 6, false)
    expect(learn.isSettled(state, ['f', 'j'])).toBe(false)
  })

  it('zieht nach lockeren Runs an und gibt nach Einbrüchen nach', () => {
    const state = learn.createLearnerState()
    learn.adjustDifficulty(state, { collapses: 0, shieldLeft: 0.9 })
    expect(state.difficulty).toBeGreaterThan(1)
    learn.adjustDifficulty(state, { collapses: 0, shieldLeft: 0.3 })
    const narrow = state.difficulty
    learn.adjustDifficulty(state, { collapses: 1, shieldLeft: 0.4 })
    expect(state.difficulty).toBeLessThan(narrow)
    for (let i = 0; i < 50; i++) learn.adjustDifficulty(state, { collapses: 2, shieldLeft: 0 })
    expect(state.difficulty).toBe(0.5)
  })
})
