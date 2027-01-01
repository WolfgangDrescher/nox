import { describe, it, expect } from 'vitest'
import { createTestGame, keyOf, ENTER, SPACE, content, story, texts } from './helpers.js'
import { createDefaultSave } from '../app/core/storage.js'
import { allLevels, availableLevels, recommendedLevel, planRun } from '../app/core/planner.js'

const LETTER = /^[a-zäöü]$/
const WORD = /^[a-zäöüß]{2,}$/
const SPELLED = /^[a-zäöü](, [a-zäöü])+$/
// Eigene Einführung («Feuer mit F, jetzt.») oder die aus Bausteinen («K. Die Sonde braucht zwei Treffer. Feuer, jetzt.»)
const TEACH = /(?:zwei Treffer\. Feuer mit ([A-ZÄÖÜ]), jetzt\.|([A-ZÄÖÜ])\. Die Sonde braucht zwei Treffer\. Feuer, jetzt\.)$/
const TEACH_PRESSES = 2
const GRIPS = ['crewGrip', 'crewGripHint', 'crewBack', 'rollCall'].map((slot) => texts.lines[slot])
const LETTERS = content.mechanics.stages[0].levels[0].crew.flatMap((member) => member.keys)
const MUSTERED = new Map(LETTERS.map((char) => [story.line('muster', { char }), char]))
// Länger als das Einsammeln des Schrotts und alle Sätze des Abspanns
const OUTRO_MS = 12000
const CHANGES_TARGETS = ['kill', 'error', 'impulse']
const NEIGHBOUR = { a: 's', s: 'a', d: 's', f: 'd', j: 'k', k: 'j', l: 'k', ö: 'l' }

// Spielt ausschließlich nach dem, was zu hören ist: Ansagen, Töne und Geräusche.
// slipEvery > 0 streut Fehlgriffe ein.
async function playByEar(game, begin, { slipEvery = 0, outroMs = OUTRO_MS } = {}) {
  let cursor = game.heard.length
  let typed = 0
  let resaidWord = null

  async function type(chars) {
    for (const char of chars) {
      typed += 1
      if (slipEvery && typed % slipEvery === 0) {
        const before = game.heard.length
        await game.press(keyOf(NEIGHBOUR[char]))
        if (game.heard.slice(before).some((entry) => entry.name === 'collapse')) {
          await game.chord(keyOf('f'), keyOf('j'))
          resaidWord = chars.join('')
        }
      }
      await game.press(keyOf(char))
      await game.wait(120)
    }
  }

  // Ein Puls gilt nur, solange seither kein Treffer und kein Fehler fiel
  const isStale = (index) => game.heard.slice(index + 1).some((later) =>
    (later.type === 'tone' && later.role === 'hit') || CHANGES_TARGETS.includes(later.name))

  async function react(entry, index) {
    if (entry.type === 'signal') return game.press(keyOf(entry.side === 'left' ? 'd' : 'k'))
    if (entry.type === 'tone' && entry.role === 'target') {
      if (entry.delay === 0 && !isStale(index)) await type([entry.char])
      return
    }
    if (entry.type === 'sfx' && entry.name === 'empty') {
      await game.wait(200)
      return game.chord(keyOf('f'), keyOf('j'))
    }
    if (entry.type === 'sfx' && entry.name === 'collapse') {
      const restarted = game.heard.slice(index + 1).some((later) => later.name === 'reload')
      return restarted ? null : game.chord(keyOf('f'), keyOf('j'))
    }
    if (entry.type !== 'say') return
    const { text } = entry
    if (text === texts.lines.echoIntro) {
      await game.wait(400)
      for (const char of 'asd') await game.press(keyOf(char))
    } else if (text === texts.lines.echoQuestion) await game.press(SPACE)
    else if (text === texts.lines.impulseLesson || text === texts.lines.impulseTry) {
      await game.wait(350)
      await game.press(SPACE)
    }
    else if (GRIPS.includes(text)) {
      await game.wait(200)
      await game.chord(keyOf('f'), keyOf('j'))
    } else if (MUSTERED.has(text) && !isStale(index)) await type([MUSTERED.get(text)])
    else if (TEACH.test(text)) {
      const [, own, built] = text.match(TEACH)
      await type(Array(TEACH_PRESSES).fill((own ?? built).toLowerCase()))
    } else if (WORD.test(text)) {
      if (resaidWord === text) resaidWord = null
      else if (!isStale(index)) await type([...text])
    } else if (SPELLED.test(text)) {
      if (!isStale(index)) await type(text.split(', '))
    } else if (!LETTER.test(text)) await game.wait(350)
  }

  await begin()
  for (let guard = 0; guard < 20000 && game.session.mode() !== 'outro'; guard++) {
    await game.wait(25)
    while (cursor < game.heard.length && game.session.mode() !== 'outro') {
      await react(game.heard[cursor], cursor)
      cursor += 1
    }
  }
  expect(game.session.mode()).toBe('outro')
  await game.wait(outroMs)
}

const sceneTexts = (level, part) => story.scene(level, part).map((line) => line.text)

const trainedSave = () => {
  const save = createDefaultSave()
  save.flags = { checked: true, reloadTaught: true, 'said:wordsIntro': true, 'said:dronesIntro': true }
  for (const char of 'fjdkaslö') save.learner.keys[char] = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
  save.progress.done.s1l1 = true
  return save
}

describe('Durchlauf nur nach Gehör', () => {
  it('führt vom ersten Start durch Systemcheck, Einführung, Wörter und Abspann', async () => {
    const game = createTestGame()
    await playByEar(game, () => game.session.start('s1l1'))

    const said = game.said()
    expect(said[0]).toBe(texts.lines.checkIntro)
    expect(said).toContain(texts.lines.sideOk)
    expect(said).toContain(texts.lines.echoNo)
    for (const part of ['before', 'finale', 'after']) expect(said).toEqual(expect.arrayContaining(sceneTexts('s1l1', part)))
    expect(said.indexOf(texts.lines.dronesIntro)).toBeLessThan(said.indexOf(texts.lines.wordsIntro))
    expect(said).toContain(texts.lines.twoAtOnce)
    expect(said).toContain(texts.lines.reloadFirst)
    expect(said.indexOf(texts.lines.impulseLesson)).toBeLessThan(said.indexOf(texts.lines.impulseLearned))
    expect(game.heard.filter((entry) => entry.name === 'impulse').length).toBeGreaterThan(0)
    expect(game.save.flags['said:impulseLesson']).toBe(true)
    const erebosLines = game.heard.filter((entry) => entry.character)
    expect(erebosLines.map((entry) => entry.text)).toEqual(['finale', 'after'].flatMap((part) =>
      story.scene('s1l1', part).filter((line) => line.voice === 'erebos').map((line) => line.text)))
    expect(erebosLines[0].character).toEqual({ name: 'erebos', ...texts.voices.erebos })
    expect(said.at(-1)).toMatch(/^Enter: .+ Escape: Menü\.$/)
    expect(said.some((text) => text.includes('ö'))).toBe(true)

    expect(game.save.flags).toMatchObject({ checked: true, echoHeard: false, reloadTaught: true })
    expect(game.save.settings.swapSides).toBe(false)
    expect(game.save.progress.done.s1l1).toBe(true)
    expect(game.save.records.s1l1.score).toBeGreaterThan(0)
    expect(game.save.xp).toBe(game.save.scrap)
    expect(game.save.scrap).toBeGreaterThan(0)
    expect(game.save.playtime['2026-01-01']).toBeGreaterThan(20)
    for (const char of 'fjdkaslö') expect(game.save.learner.keys[char].introduced, char).toBe(true)
  })

  it('bleibt mit Fehlgriffen und Schildeinbruch spielbar bis zum Ende', async () => {
    const game = createTestGame({ seed: 5 })
    await playByEar(game, () => game.session.start('s1l1'), { slipEvery: 2 })
    const sounds = game.heard.filter((entry) => entry.type === 'sfx').map((entry) => entry.name)
    expect(sounds).toContain('error')
    expect(sounds).toContain('collapse')
    expect(game.save.progress.done.s1l1).toBe(true)
    expect(game.save.learner.difficulty).toBeLessThan(1)
  })

  it('erzählt beim Wiederholen keine Story mehr und führt keine Tasten neu ein', async () => {
    const game = createTestGame({ save: trainedSave() })
    await playByEar(game, () => game.session.start('s1l1'))
    const said = game.said()
    expect(said[0]).toBe(texts.lines.rollCall)
    expect(texts.lines.chatter).toContain(said[1])
    expect(said).toContain(texts.lines.finaleAgain)
    for (const part of ['before', 'finale', 'after']) expect(said).not.toContain(sceneTexts('s1l1', part)[0])
    expect(said.some((text) => TEACH.test(text))).toBe(false)
  })

  it('schaltet die Blitzrunde frei, sobald die Tasten sitzen, und spielt sie nur nach Tönen', async () => {
    const game = createTestGame()
    let missions = 0
    while (!availableLevels(content, game.save).some((level) => level.id === 's1l1b')) {
      await playByEar(game, () => game.session.start('s1l1'))
      expect(++missions).toBeLessThan(4)
    }
    expect(game.said()).toContain(texts.levels.s1l1b.unlocked)
    expect(game.said().at(-1)).toBe('Enter: Blitzrunde: Trümmerfeld. Escape: Menü.')

    const before = game.said().length
    await playByEar(game, () => game.press(ENTER))
    const said = game.said().slice(before)
    expect(said).toEqual(expect.arrayContaining(sceneTexts('s1l1b', 'before')))
    expect(said.some((text) => /^Zeit um\. \d+ von \d+ getroffen\. Wertung [SABCD]\./.test(text))).toBe(true)
    expect(game.save.records.s1l1b.score).toBeGreaterThan(0)
    expect(game.save.learner.blitzWindowMs).toBeLessThan(content.mechanics.blitz.startWindowMs)
  })
})

describe('Mission 2', () => {
  const afterMissionOne = () => {
    const save = trainedSave()
    save.flags['said:twoAtOnce'] = true
    return save
  }

  it('wird nach Mission 1 frei und ist die nächste empfohlene Mission', async () => {
    const game = createTestGame()
    await playByEar(game, () => game.session.start('s1l1'))
    expect(game.said()).toContain(texts.levels.s1l2.unlocked)
    expect(game.heard.filter((entry) => entry.name === 'unlock').length).toBe(1)
    expect(game.said().at(-1)).toBe('Enter: Mission 2: Notstrom. Escape: Menü.')
    expect(availableLevels(content, createDefaultSave()).map((level) => level.id)).toEqual(['s1l0', 's1l1'])
  })

  it('führt E, G und H ein, mischt alte und neue Wörter und schickt Jäger', async () => {
    const game = createTestGame({ save: afterMissionOne() })
    await playByEar(game, () => game.session.start('s1l2'))
    const said = game.said()
    for (const part of ['before', 'finale', 'after']) expect(said).toEqual(expect.arrayContaining(sceneTexts('s1l2', part)))
    expect(said).toContain(story.line('teach', { char: 'e', presses: 2 }))
    expect(said).toContain('Neue Sonde, neues Geschütz. Linker Zeigefinger. Eine Taste nach rechts. G. Die Sonde braucht zwei Treffer. Feuer, jetzt.')
    expect(said).toContain('Neue Sonde, neues Geschütz. Rechter Zeigefinger. Eine Taste nach links. H. Die Sonde braucht zwei Treffer. Feuer, jetzt.')
    expect(said).toContain(texts.lines.fastIntro)
    expect(game.heard.some((entry) => entry.name === 'spawnFast')).toBe(true)
    const words = said.filter((text) => WORD.test(text))
    expect(words.some((text) => text.includes('e'))).toBe(true)
    expect(words.some((text) => content.curriculum.levels.s1l1.words.includes(text))).toBe(true)
    expect(game.save.learner.keys.e.introduced).toBe(true)
    expect(game.save.progress.done.s1l2).toBe(true)
  })

  it('plant beim ersten Mal E, G und H als neue Tasten und beim Wiederholen keine', () => {
    const spawnsOf = (plan) => plan.steps.flatMap((step) => step.spawns ?? [])
    const first = spawnsOf(planRun(content, 's1l2', afterMissionOne()))
    expect(first.filter((spawn) => spawn.type === 'teach').map((spawn) => spawn.char)).toEqual(['e', 'g', 'h'])
    expect(first.some((spawn) => spawn.fast)).toBe(true)
    expect(first.filter((spawn) => spawn.type === 'drone').every((spawn) => spawn.keys.includes('e'))).toBe(true)
    const save = afterMissionOne()
    save.learner.keys.e = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
    save.progress.done.s1l2 = true
    const late = planRun(content, 's1l2', save)
    expect(spawnsOf(late).filter((spawn) => spawn.type === 'teach').map((spawn) => spawn.char)).toEqual(['g', 'h'])
    expect(late.steps.some((step) => step.slot === 'before')).toBe(false)
    for (const char of 'gh') save.learner.keys[char] = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
    expect(spawnsOf(planRun(content, 's1l2', save)).some((spawn) => spawn.type === 'teach')).toBe(false)
    expect(spawnsOf(planRun(content, 's1l1', save)).some((spawn) => spawn.fast)).toBe(false)
  })
})

describe('Sitzung', () => {
  const isWord = (enemy) => enemy?.text.length > 1

  async function atFirstWord(game) {
    game.session.start('s1l1')
    for (let i = 0; i < 600 && !isWord(game.lastView().run.enemies[0]); i++) {
      const { kind, enemies } = game.lastView().run
      if (kind === 'reload') await game.chord(keyOf('f'), keyOf('j'))
      else if (enemies[0]) await game.press(keyOf(enemies[0].text))
      await game.wait(100)
    }
    await game.wait(400)
    return game.said().at(-1)
  }

  it('sagt mit Tabulator den Stand in Spielsprache an', async () => {
    const game = createTestGame({ save: trainedSave() })
    game.save.records.s1l1 = { score: 4200, grade: 'B', date: '2026-01-01' }
    await atFirstWord(game)
    game.session.keyDown({ kind: 'control', action: 'status' })
    expect(game.said().at(-1)).toMatch(/^Raumstation, Mission eins\. Rang Wachposten\. Combo mal \d\. Schild 100 Prozent\. \d+ Punkte\. Rekord 4200\.$/)
  })

  it('wiederholt mit der Rücktaste die letzte Ansage', async () => {
    const game = createTestGame({ save: trainedSave() })
    const word = await atFirstWord(game)
    const count = game.said().length
    game.session.keyDown({ kind: 'control', action: 'repeat' })
    expect(game.said().slice(count)).toEqual([word])
  })

  it('setzt eine unterbrochene Story-Ansage nach dem Zwischenruf fort', async () => {
    const game = createTestGame()
    game.session.start('s1l1')
    await game.wait(100)
    game.session.keyDown({ kind: 'control', action: 'repeat' })
    await game.wait(500)
    expect(game.said().slice(0, 3)).toEqual([texts.lines.checkIntro, texts.lines.checkIntro, texts.lines.checkIntro])
    expect(game.lastView().run.kind).toBe('say')
    await game.wait(400)
    expect(game.lastView().run.kind).toBe('sideTest')
  })

  it('sagt den aktiven Ziffernblock an, statt einen Fehler zu werten', async () => {
    const game = createTestGame({ save: trainedSave() })
    await atFirstWord(game)
    game.session.keyDown({ kind: 'numpad' })
    game.session.keyDown({ kind: 'numpad' })
    expect(game.said().filter((text) => text === texts.lines.numpad).length).toBe(1)
    expect(game.lastView().run.shield).toBe(100)
    expect(game.heard.some((entry) => entry.name === 'error')).toBe(false)
  })

  it('schneidet Ansagen mit Strg ab und überspringt damit Storytext', async () => {
    const game = createTestGame()
    game.session.start('s1l1')
    await game.wait(50)
    game.session.keyDown({ kind: 'silence' })
    expect(game.lastView().run.kind).toBe('sideTest')
  })

  it('hält in der Pause die Uhr an und sagt danach die Aufgabe erneut an', async () => {
    const game = createTestGame({ save: trainedSave() })
    const word = await atFirstWord(game)
    game.session.keyDown({ kind: 'control', action: 'pause' })
    expect(game.pauseRequests()).toBe(1)
    game.session.pause()
    expect(game.session.mode()).toBe('paused')
    const count = game.said().length
    game.advance(60_000)
    game.session.keyDown(keyOf('k'))
    expect(game.lastView().run.shield).toBe(100)
    game.session.resume()
    expect(game.said().slice(count)).toEqual([word])
    await game.wait(content.mechanics.timing.idleRepeatMs - 2000)
    expect(game.said().slice(count)).toEqual([word])
  })

  it('zählt die Spielzeit auch bei abgebrochenem Run, aber ohne Pausen', async () => {
    const game = createTestGame({ save: trainedSave() })
    await atFirstWord(game)
    game.session.pause()
    game.advance(600_000)
    game.session.stop()
    expect(game.save.playtime['2026-01-01']).toBeGreaterThan(0)
    expect(game.save.playtime['2026-01-01']).toBeLessThan(60)
  })

  it('führt nach dem Run mit Enter zum nächsten noch nie gespielten offenen Level, nie zum Tutorial', async () => {
    const game = createTestGame({ save: trainedSave() })
    await playByEar(game, () => game.session.start('s1l1'))
    expect(game.said().at(-1)).toBe('Enter: Blitzrunde: Trümmerfeld. Escape: Menü.')
    game.save.progress.done.s1l1b = true
    await playByEar(game, () => game.session.start('s1l1'))
    expect(game.said().at(-1)).toBe('Enter: Mission 2: Notstrom. Escape: Menü.')
    const before = game.said().length
    await playByEar(game, () => game.press(ENTER))
    expect(game.said().slice(before)).toEqual(expect.arrayContaining(sceneTexts('s1l2', 'before')))
  })

  it('wiederholt mit Enter dieselbe Mission, wenn alles Offene schon gespielt ist', async () => {
    const save = trainedSave()
    for (const level of allLevels(content.mechanics)) save.progress.done[level.id] = level.type !== 'tutorial'
    const game = createTestGame({ save })
    await playByEar(game, () => game.session.start('s1l1'))
    const record = game.save.records.s1l1.score
    const before = game.said().length
    await playByEar(game, () => game.press(ENTER))
    expect(game.said()[before]).toBe(texts.lines.rollCall)
    expect(game.said().some((text) => text.includes('Neuer Rekord.') || text.includes(`Dein Rekord steht bei ${record}.`))).toBe(true)
  })

  it('wiederholt nach dem Abspann den Hinweis auf Enter, wenn es still bleibt', async () => {
    const game = createTestGame({ save: trainedSave() })
    await playByEar(game, () => game.session.start('s1l1'))
    const prompt = game.said().at(-1)
    const count = game.said().length
    await game.wait(16000)
    expect(game.said().slice(count)).toEqual([prompt])
  })

  it('meldet eine Beförderung, sobald die Punkte für den nächsten Rang reichen', async () => {
    const save = trainedSave()
    save.xp = texts.ranks[1].xp - 1
    const game = createTestGame({ save })
    await playByEar(game, () => game.session.start('s1l1'))
    expect(game.said()).toContain(`Befördert. Du bist jetzt ${texts.ranks[1].name}.`)
    expect(story.rank(save.xp)).toBe(texts.ranks[1].name)
  })

  it('meldet innerhalb eines Rangs jede neue Stufe mit ihrem Beiwort', async () => {
    const save = trainedSave()
    save.xp = texts.ranks[1].xp / texts.rankStages.length - 1
    const game = createTestGame({ save })
    await playByEar(game, () => game.session.start('s1l1'))
    const title = story.titleOf(save.xp)
    expect(title).toMatchObject({ rank: 0, text: `${texts.rankStages[title.stage]} Wachposten` })
    expect(title.stage).toBeGreaterThan(0)
    expect(game.said()).toContain(`Neue Stufe. Du bist jetzt ${title.text}.`)
    expect(story.rank(save.xp)).toBe(`${title.text[0].toUpperCase()}${title.text.slice(1)}`)
  })

  it('schreibt den Schrott gut, zählt ihn hörbar hoch und nennt danach Menge und Guthaben', async () => {
    const save = trainedSave()
    save.scrap = 1000
    const game = createTestGame({ save })
    await playByEar(game, () => game.session.start('s1l1'))
    const scrap = game.save.scrap - 1000
    const { scrap: full } = allLevels(content.mechanics).find((level) => level.id === 's1l1')
    expect(scrap).toBeGreaterThan(full * 0.5)
    expect(scrap).toBeLessThanOrEqual(full * content.mechanics.scrap.maxShare)
    expect(game.save.xp).toBe(scrap)
    const names = game.heard.map((entry) => entry.name ?? entry.text)
    const line = `${scrap} Kilo Schrott. Du hast jetzt ${1000 + scrap}.`
    expect(names.filter((name) => name === 'scrapTick').length).toBeGreaterThan(5)
    expect(names.indexOf('scrapDone')).toBeLessThan(names.indexOf(line))
    expect(names.indexOf(line)).toBeGreaterThan(names.lastIndexOf('scrapTick'))
  })

  it('spielt die Fanfare vor dem Ergebnis, wenn der Artikel eingeschaltet und die Wertung gut ist', async () => {
    const heardWith = async (active) => {
      const save = trainedSave()
      save.workshop = { owned: ['fanfare'], active }
      const game = createTestGame({ save })
      await playByEar(game, () => game.session.start('s1l1'))
      return { game, names: game.heard.map((entry) => entry.name ?? entry.text) }
    }
    const { game, names } = await heardWith(['fanfare'])
    expect(content.mechanics.fanfare.grades).toContain(game.save.history.at(-1).grade)
    expect(names).toContain('fanfare')
    expect(names.indexOf('fanfare')).toBeLessThan(names.findIndex((name) => /^Mission beendet/.test(name)))
    expect((await heardWith([])).names).not.toContain('fanfare')
  })

  it('überspringt das Hochzählen mit einem Tastendruck und sagt die Menge sofort', async () => {
    const game = createTestGame({ save: trainedSave() })
    await playByEar(game, () => game.session.start('s1l1'), { outroMs: 400 })
    expect(game.said().some((text) => text.includes('Kilo Schrott'))).toBe(false)
    await game.press(keyOf('f'))
    expect(game.said().at(-1)).toMatch(/^\d+ Kilo Schrott\. Du hast jetzt \d+\.$/)
  })
})

describe('Spätere Missionen', () => {
  const lessons = ['s1l1', 's1l2', ...allLevels(content.mechanics).filter((level) => level.type === 'mission').map((level) => level.id).slice(2)]
  const later = lessons.slice(2)
  const after = (...done) => {
    const save = trainedSave()
    for (const slot of ['twoAtOnce', 'fastIntro', 'impulseLesson']) save.flags[`said:${slot}`] = true
    const keys = done.flatMap((id) => content.curriculum.levels[id].keyGroups.flat())
    for (const char of keys) save.learner.keys[char] = { samples: 30, accuracy: 0.95, reactionMs: 450, introduced: true }
    for (const id of done) save.progress.done[id] = true
    return save
  }
  const before = (id) => lessons.slice(0, lessons.indexOf(id))
  const taught = (id, save) => planRun(content, id, save).steps.flatMap((step) => step.spawns ?? []).filter((spawn) => spawn.type === 'teach').map((spawn) => spawn.char)

  it('führen höchstens fünf neue Tasten ein, jede mit Finger und Weg', () => {
    for (const id of later) {
      const keys = content.curriculum.levels[id].keyGroups.flat()
      expect(keys.length, id).toBeLessThanOrEqual(5)
      expect(taught(id, after(...before(id)))).toEqual(keys)
    }
    expect(story.line('teach', { char: 'z', presses: 2 })).toBe('Neue Sonde, neues Geschütz. Rechter Zeigefinger. Eine Reihe nach oben. Eine Taste nach links. Z. Die Sonde braucht zwei Treffer. Feuer, jetzt.')
  })

  it('holen zuerst G und H nach, wenn Mission 2 vor deren Einzug gespielt wurde', () => {
    const save = after('s1l1', 's1l2')
    delete save.learner.keys.g
    delete save.learner.keys.h
    expect(taught('s1l3', save).slice(0, 3)).toEqual(['g', 'h', 'r'])
  })

  it('öffnen sich mit der Mission davor und lassen sich nach Gehör bis zum Ende spielen', async () => {
    for (const id of later) {
      const game = createTestGame({ save: after(...before(id)) })
      expect(availableLevels(content, game.save).map((level) => level.id)).toContain(id)
      await playByEar(game, () => game.session.start(id))
      for (const part of ['before', 'finale', 'after']) expect(game.said()).toEqual(expect.arrayContaining(sceneTexts(id, part)))
      expect(game.save.records[id].score).toBeGreaterThan(0)
    }
  })

  it('spielen die Blitzrunden danach mit allen bis dahin eingeführten Tasten', async () => {
    for (const level of allLevels(content.mechanics).filter((entry) => entry.type === 'blitz' && !entry.settled)) {
      const done = lessons.slice(0, lessons.indexOf(level.requires) + 1)
      const game = createTestGame({ save: after(...done) })
      const { steps } = planRun(content, level.id, game.save)
      expect(steps.find((step) => step.kind === 'blitz').keys).toEqual(done.flatMap((id) => content.curriculum.levels[id].keyGroups.flat()))
      await playByEar(game, () => game.session.start(level.id))
      expect(game.said()).toEqual(expect.arrayContaining(sceneTexts(level.id, 'before')))
      expect(game.save.records[level.id].score).toBeGreaterThan(0)
    }
  })

  it('rufen beim Wiederholen nur so viele Tasten zum Appell wie erlaubt, die unsicherste immer', () => {
    const save = after('s1l1', 's1l2', 's1l3')
    for (const char of 'rutz') save.learner.keys[char].accuracy = 0.7
    save.learner.keys.z.accuracy = 0.4
    const few = { ...content, mechanics: { ...content.mechanics, rollCall: { maxKeys: 2 } } }
    const called = planRun(few, 's1l3', save).steps.filter((step) => step.kind === 'press').map((step) => step.char)
    expect(called.length).toBe(2)
    expect(called).toContain('z')
  })
})

describe('Tutorial', () => {
  it('stellt jeden Finger vor, verlangt nach jedem Ausflug den Griff auf die Kerben und endet mit der Musterung', async () => {
    const game = createTestGame()
    await playByEar(game, () => game.session.start('s1l0'))
    const said = game.said()
    for (const finger of Object.keys(texts.crew)) expect(said).toContain(texts.crew[finger])
    expect(said).toContain('Eine Reihe nach oben. Eine Taste nach rechts. T.')
    expect(said.filter((text) => text === texts.lines.crewBack).length).toBe(LETTERS.length - Object.keys(texts.crew).length)
    expect(said).toContain('Rechter Ringfinger. Eine Reihe nach oben.')
    expect(said).toContain(texts.lines.crewEnd)
    expect(said.at(-1)).toBe('Enter: Mission 1: Nachtschicht. Escape: Menü.')
    expect(game.heard.filter((entry) => entry.type === 'tone' && entry.role === 'hit').length).toBe(LETTERS.length + content.mechanics.stages[0].levels[0].muster.length)
  })

  it('zahlt festen Schrott, wertet nichts, lehrt das Nachladen und führt keine Taste als gelernt', async () => {
    const game = createTestGame()
    await playByEar(game, () => game.session.start('s1l0'))
    expect(game.save.scrap).toBe(content.mechanics.stages[0].levels[0].scrap)
    expect(game.save.records.s1l0).toBeUndefined()
    expect(game.save.history).toEqual([])
    expect(game.save.flags.reloadTaught).toBe(true)
    expect(game.save.progress.done.s1l0).toBe(true)
    expect(Object.keys(game.save.learner.keys)).toEqual([])
    expect(planRun(content, 's1l1', game.save).steps.some((step) => step.explain)).toBe(false)
  })

  it('nennt bei falschen Tasten erst die Richtung und dann Finger, Weg und Taste', async () => {
    const save = createDefaultSave()
    save.flags.checked = true
    const game = createTestGame({ save })
    game.session.start('s1l0')
    await game.wait(400)
    await game.chord(keyOf('f'), keyOf('j'))
    for (let index = 0; index < 40 && !game.said().includes(texts.crew.L2); index++) await game.press(ENTER)
    await game.wait(400)
    await game.press(keyOf('f'))
    await game.wait(600)
    expect(game.said().at(-1)).toBe('Eine Reihe nach oben. R.')
    for (const wrong of 'ggg') await game.press(keyOf(wrong))
    expect(game.said().slice(-2)).toEqual([story.line('hintDirection', { from: 'g', to: 'r' }), 'Linker Zeigefinger. Eine Reihe nach oben. R.'])
    expect(game.heard.some((entry) => entry.name === 'collapse')).toBe(false)
  })
})

describe('Appell', () => {
  const shaky = () => {
    const save = trainedSave()
    for (const char of 'sl') save.learner.keys[char] = { samples: 30, accuracy: 0.6, reactionMs: 900, introduced: true }
    return save
  }

  it('ruft vor einer bekannten Mission nach dem Griff die unsichersten Tasten mit ihrem Finger auf', () => {
    const { steps } = planRun(content, 's1l1', shaky())
    const call = steps.slice(0, steps.findIndex((step) => step.kind === 'wave'))
    expect(call.map((step) => step.slot)).toEqual(['rollCallFirst', 'rollCall', ...Array(8).fill('rollKey'), 'rollCallDone'])
    expect(call.filter((step) => step.kind === 'press').map((step) => step.char)).toEqual([...'fjdkaslö'])
    expect(story.line('rollKey', { char: 's' })).toBe('Linker Ringfinger. S.')
  })

  it('schrumpft auf den Griff, sobald alle Tasten der Mission sitzen, und bleibt in der Blitzrunde beim Griff', () => {
    const slots = (id, save) => planRun(content, id, save).steps.filter((step) => ['reload', 'press'].includes(step.kind) && step.slot).map((step) => step.slot)
    expect(slots('s1l1', trainedSave())).toEqual(['rollCall'])
    expect(slots('s1l1b', shaky())).toEqual(['rollCall'])
    expect(slots('s1l1', createDefaultSave())).toEqual([])
  })

  it('lässt sich nach Gehör spielen und kostet weder Schild noch Punkte', async () => {
    const game = createTestGame({ save: shaky() })
    await playByEar(game, () => game.session.start('s1l1'))
    expect(game.said()).toContain('Linker Ringfinger. S.')
    expect(game.said()).toContain(texts.lines.rollCallDone)
  })
})

describe('Ablaufplan', () => {
  it('führt neue Tasten im Gefecht ein und lässt in jeder Welle nur tippbare Ziele zu', () => {
    const { steps } = planRun(content, 's1l1', createDefaultSave())
    const known = []
    for (const spawn of steps.flatMap((step) => step.spawns ?? [])) {
      if (spawn.type === 'teach') known.push(spawn.char)
      if (spawn.type === 'drone') expect(spawn.keys.every((char) => known.includes(char))).toBe(true)
      if (spawn.type !== 'word') continue
      expect(spawn.pool.length).toBeGreaterThan(0)
      for (const item of spawn.pool) expect([...item.text].every((char) => known.includes(char)), item.text).toBe(true)
    }
    expect(known).toEqual(content.curriculum.levels.s1l1.keyGroups.flat())
    expect(steps.filter((step) => step.kind === 'reload' && step.explain).length).toBe(1)
    expect(steps.filter((step) => step.once).map((step) => step.slot)).toEqual(['dronesIntro', 'wordsIntro'])
    expect(steps.at(-2)).toMatchObject({ kind: 'wave', finale: true })
    expect(steps.at(-1).kind).toBe('end')
  })

  it('erzählt die Szenen nur beim ersten Mal und lässt den Gegenspieler erst danach spotten', () => {
    const first = planRun(content, 's1l1', createDefaultSave())
    const again = planRun(content, 's1l1', trainedSave())
    const slots = (plan) => plan.steps.filter((step) => step.kind === 'say').map((step) => step.slot)
    expect(slots(first).filter((slot) => slot === 'before').length).toBe(texts.levels.s1l1.before.length)
    expect(slots(first)).toContain('finale')
    expect(slots(again)).toEqual(['finaleAgain'])
    expect([first.taunts, again.taunts]).toEqual([false, true])
    expect(again.steps.slice(0, 2)).toMatchObject([{ kind: 'reload', slot: 'rollCall' }, { kind: 'wave', chatter: true }])
  })

  it('empfiehlt die erste offene Mission und danach die zuletzt freigeschaltete', () => {
    const save = createDefaultSave()
    expect(recommendedLevel(content, save)).toBe('s1l0')
    expect(availableLevels(content, save).map((level) => level.id)).toEqual(['s1l0', 's1l1'])
    expect(recommendedLevel(content, trainedSave())).toBe('s1l0')
    const shown = trainedSave()
    shown.progress.done.s1l0 = true
    expect(recommendedLevel(content, shown)).toBe('s1l1b')
  })
})
