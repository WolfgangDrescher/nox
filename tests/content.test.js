import { readFileSync } from 'node:fs'
import soundGuide from '../app/data/soundGuide.json'
import soundData from '../app/data/sound.json'
import { describe, it, expect } from 'vitest'
import { content, curriculum, mechanics, sound, texts, layout, story } from './helpers.js'
import { allLevels, keysUpTo, keysBefore, isTypeable, wordPool, lockOf } from '../app/core/planner.js'
import { createDefaultSave } from '../app/core/storage.js'
import { midiOfKey, frequencyOfMidi, panOfColumn } from '../app/core/tuning.js'

describe('Lehrplan', () => {
  it('verlangt in jedem Wort nur freigeschaltete Tasten', () => {
    for (const level of allLevels(mechanics).filter((entry) => entry.curriculum)) {
      const unlocked = keysUpTo(content, level.id)
      const { words, bursts } = curriculum.levels[level.curriculum]
      for (const text of [...words, ...bursts]) {
        expect(isTypeable(text, unlocked), `${level.id}: ${text}`).toBe(true)
      }
    }
  })

  it('bietet beim ersten Durchlauf für jede Tastengruppe mit Wörtern auch tippbare an', () => {
    for (const level of allLevels(mechanics).filter((entry) => entry.type === 'mission')) {
      const known = keysBefore(content, level.id)
      const reached = new Set()
      for (const group of curriculum.levels[level.curriculum].keyGroups) {
        known.push(...group)
        wordPool(curriculum, level.curriculum, known).forEach((item) => reached.add(item.text))
      }
      expect(reached.size).toBe(curriculum.levels[level.curriculum].words.length + curriculum.levels[level.curriculum].bursts.length)
    }
  })

  it('kennt jede Taste des Lehrplans auf der Tastatur und jedes Wort nur einmal', () => {
    for (const { keyGroups, words } of Object.values(curriculum.levels)) {
      for (const char of keyGroups.flat()) expect(layout.keyByChar(char), char).toBeDefined()
      expect(new Set(words).size).toBe(words.length)
    }
  })
})

describe('Story-Daten', () => {
  it('haben Texte für jedes Level und jede Stage', () => {
    for (const level of allLevels(mechanics)) {
      for (const field of ['name', 'place', 'before', 'after']) expect(texts.levels[level.id][field], `${level.id}.${field}`).toBeTruthy()
      expect(texts.stages[level.stage].name).toBeTruthy()
    }
  })

  it('beschreiben den Weg zu einer Taste vom Finger aus', () => {
    expect(story.path('f')).toBe('Linker Zeigefinger.')
    expect(story.path('e')).toBe('Linker Mittelfinger. Eine Reihe nach oben.')
    expect(story.path('g')).toBe('Linker Zeigefinger. Eine Taste nach rechts.')
    expect(story.path('z')).toBe('Rechter Zeigefinger. Eine Reihe nach oben. Eine Taste nach links.')
    expect(story.path('ä')).toBe('Rechter kleiner Finger. Eine Taste nach rechts.')
    expect(story.path('ß')).toBe('Rechter kleiner Finger. Zwei Reihen nach oben. Eine Taste nach rechts.')
    expect(story.line('hintLetter', { char: 'ß' })).toBe('Rechter kleiner Finger. Zwei Reihen nach oben. Eine Taste nach rechts. Eszett.')
  })

  it('sagen, in welcher Richtung die richtige Taste liegt', () => {
    expect(story.direction('s', 'd')).toBe('Eine Taste weiter rechts.')
    expect(story.direction('l', 'j')).toBe('2 Tasten weiter links.')
    expect(story.direction('d', 'k')).toBe('Andere Hand.')
    expect(story.direction('d', 'e')).toBe('Eine Reihe höher.')
  })

  it('buchstabieren Silbenstöße und sprechen Wörter am Stück', () => {
    expect(story.line('word', { text: 'jö', spell: true })).toBe('j, ö')
    expect(story.line('word', { text: 'kajak', spell: false })).toBe('kajak')
  })
})

describe('Mannschaft im Tutorial', () => {
  const { crew, muster } = allLevels(mechanics).find((level) => level.type === 'tutorial')
  const letters = layout.rows.flatMap((row) => row.keys.map(([, char]) => char)).filter((char) => /\p{L}/u.test(char))

  it('teilt jedem Finger genau seine Buchstaben zu, die Heimtaste zuerst, und lässt keinen aus', () => {
    expect(crew.flatMap((member) => member.keys).sort()).toEqual([...letters].sort())
    for (const { finger, keys } of crew) {
      for (const char of keys) expect(layout.pathTo(char).finger, char).toBe(finger)
      expect(layout.pathTo(keys[0])).toMatchObject({ rows: 0, columns: 0 })
      expect(texts.crew[finger]).toContain(`Sein Platz ist ${keys[0].toUpperCase()}.`)
    }
  })

  it('mustert nur Tasten außerhalb der Grundreihe, jede mit eigenem Weg', () => {
    const paths = muster.map((char) => story.line('muster', { char }))
    expect(new Set(paths).size).toBe(muster.length)
    for (const char of muster) expect(layout.pathTo(char).rows !== 0 || layout.pathTo(char).columns !== 0, char).toBe(true)
  })
})

describe('Tonbelegung', () => {
  const { tuning, stereo } = sound
  const chromatic = tuning.maps.chromatic
  const midi = (char, map = chromatic) => midiOfKey(layout.keyByChar(char), map)
  const allChars = layout.rows.flatMap((row) => row.keys.map(([, char]) => char))

  it('vergibt in jeder Tonbelegung auf der ganzen Tastatur keinen Ton doppelt', () => {
    for (const [name, map] of Object.entries(tuning.maps)) {
      const notes = allChars.map((char) => midi(char, map))
      expect(new Set(notes).size, name).toBe(notes.length)
    }
  })

  it('lässt in jeder Tonbelegung die Grundreihe nach rechts steigen und J auf dem Kammerton', () => {
    for (const [name, map] of Object.entries(tuning.maps)) {
      const notes = [...'asdfghjklöä'].map((char) => midi(char, map))
      expect(notes, name).toEqual([...notes].sort((a, b) => a - b))
      expect(midi('j', map), name).toBe(69)
    }
    expect(tuning.maps[tuning.defaultMap]).toBeDefined()
  })

  it('verrät chromatisch mit dem Tonnamen die Spalte und mit der Oktave die Reihe', () => {
    for (const [upper, home, lower] of ['qay', 'wsx', 'edc', 'ujm']) {
      expect(midi(upper) - midi(home)).toBe(12)
      expect(midi(home) - midi(lower)).toBe(12)
    }
    expect(midi('s') - midi('a')).toBe(1)
  })

  it('bleibt pentatonisch in jeder Reihe bei fünf Tönen pro Oktave', () => {
    for (const row of ['qwertzuiop', 'asdfghjklö', 'yxcvbnm']) {
      expect(new Set([...row].map((char) => midi(char, tuning.maps.pentatonic) % 12)).size, row).toBe(5)
    }
  })

  it('stimmt gleichstufig auf den gewählten Kammerton', () => {
    expect(frequencyOfMidi(69, 442)).toBe(442)
    expect(frequencyOfMidi(57, 440)).toBeCloseTo(220)
  })

  it('verteilt die Tasten von links nach rechts, nie hart auf einem Ohr', () => {
    const pans = [...'asdfghjklö'].map((char) => panOfColumn(layout.keyByChar(char).column, stereo))
    expect(pans).toEqual([...pans].sort((a, b) => a - b))
    expect(Math.max(...pans.map(Math.abs))).toBeLessThanOrEqual(stereo.maxPan)
    expect(panOfColumn(0, stereo, true)).toBe(-panOfColumn(0, stereo))
  })

  it('hat für jedes Geräusch der Spiellogik eine Klangbeschreibung', () => {
    const used = ['error', 'errorSoft', 'dry', 'press', 'spawn', 'kill', 'zap', 'loot', 'comboUp', 'comboBreak', 'lock', 'empty', 'reload', 'collapse', 'impact', 'start', 'charged', 'impulse', 'finale', 'spawnFast']
    for (const name of used) expect(sound.sfx[name], name).toBeDefined()
    for (const layers of Object.values(sound.sfx)) {
      for (const layer of layers) expect(layer.noise ? layer.q : layer.partials).toBeDefined()
    }
  })
})

describe('Klangseite', () => {
  const steps = soundGuide.groups.flatMap((group) => group.sounds.flatMap((sound) => sound.play))

  it('spielt nur Klänge und Tasten, die es gibt', () => {
    for (const step of steps) {
      if (step.sfx) expect(Object.keys(soundData.sfx)).toContain(step.sfx)
      else expect(Object.keys(soundData.worlds.station.roles)).toContain(step.role)
    }
  })

  it('erklärt jedes Geräusch, das im Spiel vorkommt', () => {
    const source = ['run.js', 'session.js'].map((file) => readFileSync(new URL(`../app/core/${file}`, import.meta.url), 'utf8')).join('')
    const used = [...source.matchAll(/'([a-zA-Z]+)'/g)].map((match) => match[1]).filter((name) => name in soundData.sfx)
    const explained = steps.map((step) => step.sfx)
    for (const name of new Set(used)) expect(explained).toContain(name)
  })
})

describe('Impuls', () => {
  it('nennt in der Einführung die Zahl der Abschüsse, die ihn wirklich laden', () => {
    const word = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'][mechanics.impulse.killsToCharge]
    for (const slot of ['impulseLesson', 'impulseLearned']) expect(texts.lines[slot]).toContain(`${word} Abschüssen`)
  })
})

describe('Titel', () => {
  it('steigen mit den Punkten durch alle Stufen jedes Rangs, ohne eine auszulassen', () => {
    const titles = []
    for (let xp = 0; xp <= texts.rankEnd; xp += 500) {
      const { text } = story.titleOf(xp)
      if (titles.at(-1) !== text) titles.push(text)
    }
    expect(titles.length).toBe(texts.ranks.length * texts.rankStages.length)
    expect(titles.slice(0, 6)).toEqual(['Wachposten', 'brauchbarer Wachposten', 'gefürchteter Wachposten', 'superheftiger Wachposten', 'käseüberbackener Wachposten', 'Funker'])
    expect(titles.at(-1)).toBe('käseüberbackener Kommandant')
    expect(story.titleOf(texts.rankEnd * 10).text).toBe('käseüberbackener Kommandant')
  })
})

describe('Schrott und Titel-Leiter', () => {
  const levels = allLevels(content.mechanics)
  const missions = levels.filter((level) => level.type === 'mission')

  it('gibt jedem Level einen Schrottwert, der Blitzrunde weniger als einer Mission', () => {
    for (const level of levels) expect(level.scrap, level.id).toBeGreaterThan(0)
    const smallest = Math.min(...missions.map((level) => level.scrap))
    for (const level of levels.filter((entry) => entry.type === 'blitz')) expect(level.scrap).toBeLessThan(smallest)
  })

  it('lässt den Schrottwert von Mission zu Mission nur mässig steigen', () => {
    missions.slice(1).forEach((level, index) => {
      expect(level.scrap).toBeGreaterThanOrEqual(missions[index].scrap)
      expect(level.scrap).toBeLessThanOrEqual(missions[index].scrap * 1.25)
    })
  })

  it('bringt früh oft eine Stufe und hält auch die letzte in Reichweite', () => {
    const run = missions[0].scrap
    const bounds = [...texts.ranks.map((rank) => rank.xp), texts.rankEnd]
    const steps = bounds.slice(1).map((next, index) => (next - bounds[index]) / texts.rankStages.length)
    expect(steps[0]).toBeLessThanOrEqual(run)
    expect(Math.max(...steps)).toBeLessThanOrEqual(run * 4)
    steps.slice(1).forEach((step, index) => expect(step).toBeGreaterThan(steps[index]))
  })
})

describe('Gesperrte Level', () => {
  it('nennen, was sie öffnet: erst die fehlende Mission, dann die noch unsicheren Tasten', () => {
    const save = createDefaultSave()
    const blitz = allLevels(mechanics).find((level) => level.type === 'blitz')
    expect(lockOf(content, save, blitz)).toEqual({ requires: 's1l1' })
    save.progress.done.s1l1 = true
    for (const char of 'fjdkasl') save.learner.keys[char] = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
    expect(lockOf(content, save, blitz)).toEqual({ keys: ['ö'], practice: 's1l1' })
    save.learner.keys['ö'] = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
    expect(lockOf(content, save, blitz)).toBeNull()
  })

  it('öffnen spätere Blitzrunden schon mit der gespielten Mission, auch wenn Tasten noch wackeln', () => {
    const save = createDefaultSave()
    for (const blitz of allLevels(mechanics).filter((level) => level.type === 'blitz' && !level.settled)) {
      expect(lockOf(content, save, blitz)).toEqual({ requires: blitz.requires })
      save.progress.done[blitz.requires] = true
      expect(lockOf(content, save, blitz)).toBeNull()
      expect(blitz.curriculum).toBe(blitz.requires)
    }
  })
})
