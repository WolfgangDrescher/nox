import { describe, it, expect } from 'vitest'
import { story, texts, keyOf, ENTER, SPACE } from './helpers.js'
import { createExplorer } from '../app/core/explorer.js'

function startExplorer(quizKeys = ['f', 'j']) {
  const heard = []
  let finish = null
  const audio = {
    keyTone: (char, role) => heard.push(`${role} ${char}`),
    sfx: (name) => heard.push(name),
    setWorld: (world) => heard.push(`welt ${world}`),
  }
  const voice = {
    speak(text) {
      heard.push(`sagt: ${text}`)
      return new Promise((resolve) => { finish = resolve })
    },
    cancel: () => heard.push('still'),
  }
  const explorer = createExplorer({ world: 'station', story, audio, voice, rng: () => 0, quizKeys: () => quizKeys })
  const spoken = async () => { finish('end'); await Promise.resolve(); await Promise.resolve() }
  return { explorer, heard, spoken, take: () => heard.splice(0) }
}

describe('Tonlabor', () => {
  it('spielt zu jeder Taste ihren Ton und nennt Buchstabe und Finger', () => {
    const game = startExplorer()
    game.explorer.start()
    expect(game.take()).toEqual(['welt station', `sagt: ${texts.lines.exploreIntro}`])
    game.explorer.keyDown(keyOf('f'))
    game.explorer.keyDown(keyOf('ö'))
    game.explorer.keyDown(keyOf('q'))
    expect(game.take()).toEqual(['hit f', 'sagt: F. Linker Zeigefinger.', 'hit ö', 'sagt: Ö. Rechter kleiner Finger.', 'hit q', 'sagt: Q. Linker kleiner Finger.'])
  })

  it('schaltet mit der Leertaste erst die Finger, dann die Buchstaben ab und danach beides wieder an', () => {
    const game = startExplorer()
    game.explorer.keyDown(SPACE)
    game.explorer.keyDown(keyOf('f'))
    expect(game.take()).toEqual([`sagt: ${texts.lines.exploreLettersOn}`, 'hit f', 'sagt: f'])
    game.explorer.keyDown(SPACE)
    game.explorer.keyDown(keyOf('f'))
    expect(game.take()).toEqual([`sagt: ${texts.lines.exploreLettersOff}`, 'hit f'])
    game.explorer.keyDown(SPACE)
    game.explorer.keyDown(keyOf('f'))
    expect(game.take()).toEqual([`sagt: ${texts.lines.exploreFingersOn}`, 'hit f', 'sagt: F. Linker Zeigefinger.'])
  })

  it('wiederholt mit der Rücktaste die letzte Taste', () => {
    const game = startExplorer()
    game.explorer.keyDown(keyOf('k'))
    game.take()
    game.explorer.keyDown({ kind: 'control', action: 'repeat' })
    expect(game.take()).toEqual(['hit k', 'sagt: K. Rechter Mittelfinger.'])
  })

  it('gibt im Ratespiel einen Ton vor und bestätigt die richtige Taste mit Ton und Buchstabe', async () => {
    const game = startExplorer()
    game.explorer.keyDown(ENTER)
    await game.spoken()
    expect(game.take()).toEqual([`sagt: ${texts.lines.exploreQuizOn}`, 'target f'])
    game.explorer.keyDown(keyOf('f'))
    expect(game.take()).toEqual(['zap', 'hit f', 'sagt: f'])
    await game.spoken()
    expect(game.take()).toEqual(['target j'])
    game.explorer.keyDown({ kind: 'control', action: 'repeat' })
    expect(game.take()).toEqual(['target j'])
  })

  it('spielt nach einem Fehlgriff den Ton erneut und verrät nach drei die Taste', async () => {
    const game = startExplorer()
    game.explorer.keyDown(ENTER)
    await game.spoken()
    game.take()
    game.explorer.keyDown(keyOf('k'))
    expect(game.take()).toEqual(['error', 'hint f'])
    game.explorer.keyDown(keyOf('k'))
    game.explorer.keyDown(keyOf('k'))
    expect(game.take().slice(-2)).toEqual(['error', 'sagt: Gesucht ist die Taste F, probier sie.'])
    game.explorer.keyDown(keyOf('f'))
    await game.spoken()
    game.explorer.keyDown(ENTER)
    expect(game.take().at(-1)).toBe('sagt: Ratespiel beendet. 0 von 2 beim ersten Versuch.')
    expect(game.explorer.view().quiz).toBeNull()
  })
})
