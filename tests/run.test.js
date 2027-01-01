import { describe, it, expect } from 'vitest'
import { layout, mechanics, seededRng, keyOf, ENTER, SPACE } from './helpers.js'
import { createRun } from '../app/core/run.js'
import { createLearnerState } from '../app/core/learner.js'

const wordSpawn = (text, spell = false) => ({ type: 'word', pool: [{ text, spell }], prefer: [] })
const word = (text, spell = false) => ({ kind: 'wave', spawns: [wordSpawn(text, spell)] })
const drones = (keys, count, maxActive = 1) => ({ kind: 'wave', maxActive, spawns: Array(count).fill({ type: 'drone', keys }) })
const teach = (char) => ({ kind: 'wave', spawns: [{ type: 'teach', char, presses: 2 }] })

function startRun(steps, { type = 'mission', learner = createLearnerState(), said = [], taunts = false, rng = seededRng(2) } = {}) {
  const plan = { level: { id: 'test', type }, steps: [...steps, { kind: 'end' }], said, taunts }
  const run = createRun({ plan, learner, layout, mechanics, rng })
  let time = 0
  const effects = [...run.begin(time)]
  const api = {
    run, learner, effects,
    press(char, afterMs = 800) {
      time += afterMs
      const result = run.key(typeof char === 'string' ? keyOf(char) : char, time)
      run.keyUp(typeof char === 'string' ? layout.codeOf(char) : char.code)
      effects.push(...result)
      return result
    },
    type(text, intervalMs = 200) { for (const char of text) api.press(char, intervalMs) },
    chord() {
      time += 100
      const result = [...run.key(keyOf('f'), time), ...run.key(keyOf('j'), time)]
      run.keyUp('KeyF'); run.keyUp('KeyJ')
      effects.push(...result)
      return result
    },
    wait(ms) {
      const result = []
      for (const end = time + ms; time < end;) { time += 25; result.push(...run.tick(time)) }
      effects.push(...result)
      return result
    },
    spoken() {
      const pending = effects.filter((effect) => effect.type === 'say' && effect.id !== null).at(-1)
      const result = run.spoken(pending.id, time)
      effects.push(...result)
      return result
    },
    result: () => effects.find((effect) => effect.type === 'end')?.result,
  }
  return api
}

const names = (effects, type) => effects.filter((effect) => effect.type === type).map((effect) => effect.name ?? effect.slot ?? effect.char)

describe('Wörter', () => {
  it('sagen sich an, jeder richtige Buchstabe klingt, der letzte erledigt den Gegner', () => {
    const game = startRun([word('das')])
    expect(game.effects).toContainEqual({ type: 'say', id: 1, slot: 'word', vars: { text: 'das', spell: false }, keep: true })
    expect(game.effects.filter((effect) => effect.type === 'tone')).toEqual([])
    expect(game.press('d')).toEqual([{ type: 'tone', char: 'd', role: 'hit', delay: 0, gain: 1 }])
    game.press('a')
    expect(names(game.press('s'), 'sfx')).toEqual(['kill', 'loot', 'comboUp'])
    game.wait(500)
    expect(game.result()).toMatchObject({ hits: 3, errors: 0, collapses: 0, arrivals: 0 })
  })

  it('beantworten einen Fehler mit Geräusch, Schildverlust und dem Ton der richtigen Taste', () => {
    const game = startRun([word('das')])
    const effects = game.press('k')
    expect(effects).toContainEqual({ type: 'sfx', name: 'error', char: null, delay: 0 })
    expect(effects).toContainEqual({ type: 'tone', char: 'd', role: 'hint', delay: mechanics.timing.hintDelay, gain: 1 })
    expect(effects.some((effect) => effect.type === 'tone' && effect.char === 'k')).toBe(false)
    expect(game.run.snapshot().shield).toBe(100 - mechanics.shield.errorDamage)
    expect(game.run.snapshot().enemies[0].position).toBe(0)
  })

  it('geben bei wiederholtem Fehler erst die Richtung, dann Buchstabe und Finger an', () => {
    const game = startRun([word('das')])
    expect(names(game.press('s'), 'say')).toEqual([])
    expect(game.press('s').find((effect) => effect.type === 'say')).toMatchObject({ slot: 'hintDirection', vars: { from: 's', to: 'd' } })
    expect(game.press('k').find((effect) => effect.type === 'say')).toMatchObject({ slot: 'hintLetter', vars: { char: 'd' } })
  })

  it('werten nach einem Fehler weitergetippte Tasten nicht und sagen dann, wo es weitergeht', () => {
    const game = startRun([word('kajak')])
    game.press('k', 150); game.press('a', 150)
    expect(names(game.press('h', 150), 'sfx')).toEqual(['error'])
    const shield = game.run.snapshot().shield
    expect([...game.press('a', 150), ...game.press('k', 150)]).toEqual([])
    expect(game.run.snapshot().shield).toBe(shield)
    expect(game.run.snapshot().enemies[0].position).toBe(2)
    const resumed = game.wait(mechanics.timing.stumbleQuietMs + 50)
    expect(resumed).toContainEqual({ type: 'tone', char: 'j', role: 'hint', delay: 0, gain: 1 })
    expect(resumed.find((effect) => effect.type === 'say')).toMatchObject({ slot: 'resumeAt', vars: { char: 'j' } })
    game.type('jak', 150)
    game.wait(500)
    expect(game.result()).toMatchObject({ errors: 1, hits: 5 })
  })

  it('nehmen die richtige Taste direkt nach dem Fehler sofort an', () => {
    const game = startRun([word('das')])
    game.press('k', 150)
    expect(names(game.press('d', 150), 'tone')).toEqual(['d'])
    expect(names(game.wait(mechanics.timing.stumbleQuietMs + 50), 'say')).toEqual([])
  })

  it('erinnern nach vielen Fehlern am Stück an die Kerben', () => {
    const game = startRun([word('da'), word('ja')])
    game.press('k'); game.press('k'); game.press('k'); game.press('k')
    expect(names(game.press('k'), 'say')).toEqual(['anchorReminder'])
  })

  it('brechen bei leerem Schild nicht ab, sondern verlangen den Griff auf beide Kerben', () => {
    const game = startRun([word('das')])
    let collapsed = []
    for (let i = 0; i < 30 && !game.run.snapshot().needsRestart; i++) collapsed = game.press('k')
    expect(names(collapsed, 'sfx')).toContain('collapse')
    expect(names(collapsed, 'say')).toEqual(['shieldDown'])
    expect(names(game.press('d'), 'sfx')).toEqual(['dry'])
    expect(game.run.snapshot().enemies[0].position).toBe(0)

    const restarted = game.chord()
    expect(names(restarted, 'sfx')).toEqual(['reload'])
    expect(names(restarted, 'say')).toEqual(['word'])
    expect(game.run.snapshot()).toMatchObject({ needsRestart: false, shield: mechanics.shield.restart })
    game.type('das')
    game.wait(500)
    expect(game.result().collapses).toBe(1)
  })

  it('belohnen fehlerfreie Wörter mit Combo und gleichmäßigen Rhythmus doppelt', () => {
    const steady = startRun([word('das'), word('als'), word('das'), word('als')])
    const uneven = startRun([word('das'), word('als'), word('das'), word('als')])
    for (let i = 0; i < 4; i++) {
      steady.type(i % 2 ? 'als' : 'das', 200); steady.wait(500)
      const text = i % 2 ? 'als' : 'das'
      uneven.press(text[0], 200); uneven.press(text[1], 150); uneven.press(text[2], 900); uneven.wait(500)
    }
    expect(steady.result().bestMultiplier).toBeGreaterThan(uneven.result().bestMultiplier)
    expect(steady.result().score).toBeGreaterThan(uneven.result().score)
    expect(names(steady.effects, 'sfx')).toContain('comboUp')
  })

  it('lassen die Combo bei einem Fehler reißen', () => {
    const game = startRun([word('das'), word('als'), word('das'), word('als')])
    game.type('das'); game.wait(500); game.type('als'); game.wait(500)
    expect(game.run.snapshot().multiplier).toBe(3)
    expect(names(game.press('k'), 'sfx')).toContain('comboBreak')
    expect(game.run.snapshot().multiplier).toBe(1)
  })

  it('füttern das Lernmodell mit Treffern, Fehlern und Übergangszeiten', () => {
    const game = startRun([word('das')])
    game.press('k'); game.press('d'); game.press('a', 300); game.press('s', 500)
    expect(game.learner.keys.d).toMatchObject({ samples: 1 })
    expect(game.learner.keys.d.accuracy).toBeLessThan(0.5)
    expect(game.learner.keys.s.reactionMs).toBe(500)
    expect(game.learner.pairs.as.intervalMs).toBe(500)
    expect(game.learner.keys.k).toBeUndefined()
  })

  it('vergeben die Wertung nach Punkten im Verhältnis zum fehlerfreien Durchgang', () => {
    const clean = startRun([word('das'), word('als')])
    clean.type('das'); clean.wait(500); clean.type('als'); clean.wait(500)
    const messy = startRun([word('das'), word('als')])
    for (const text of ['das', 'als']) {
      for (const char of text) { messy.press('k'); messy.press(char) }
      messy.wait(500)
    }
    expect(['S', 'A']).toContain(clean.result().grade)
    expect(clean.result().score).toBeGreaterThan(messy.result().score)
    expect('SABCD'.indexOf(messy.result().grade)).toBeGreaterThan('SABCD'.indexOf(clean.result().grade))
  })
})

describe('Anflug', () => {
  const pulses = (effects) => effects.filter((effect) => effect.type === 'tone' && effect.role === 'target')

  it('lässt Gegner mit dem Ton ihrer Taste näher kommen: lauter und schneller', () => {
    const game = startRun([drones(['f'], 1)])
    const early = pulses(game.wait(4000))
    const late = pulses(game.wait(4000))
    expect(early.every((pulse) => pulse.char === 'f')).toBe(true)
    expect(late.length).toBeGreaterThan(early.length)
    expect(late.at(-1).gain).toBeGreaterThan(early[0].gain)
    expect(game.run.snapshot().enemies[0].distance).toBeLessThan(50)
  })

  it('lässt ein Wort als schnelle Tonfolge erklingen und hilft erst nach einem Fehler mit einzelnen Tönen', () => {
    const game = startRun([word('das')])
    const first = pulses([...game.effects, ...game.wait(700)])
    expect(first.slice(0, 3).map((pulse) => pulse.char)).toEqual(['d', 'a', 's'])
    expect(first[1].delay).toBeGreaterThan(first[0].delay)
    game.press('d')
    const rest = pulses(game.wait(mechanics.enemies.melodyAfterHitMs + 100))
    expect(rest.slice(0, 2).map((pulse) => pulse.char)).toEqual(['a', 's'])
    game.press('k')
    const guided = pulses(game.wait(3000))
    expect(guided.length).toBeGreaterThan(1)
    expect(guided.every((pulse) => pulse.char === 'a' && pulse.delay === 0)).toBe(true)
  })

  it('kostet Schild, wenn ein Gegner ankommt, und wirft ihn dann zurück', () => {
    const game = startRun([drones(['f'], 1)])
    const effects = game.wait(mechanics.enemies.droneApproachMs + 200)
    expect(names(effects, 'sfx')).toEqual(['impact'])
    expect(game.run.snapshot().shield).toBe(100 - mechanics.shield.arrivalDamage)
    expect(game.run.snapshot().enemies[0].distance).toBeGreaterThan(50)
    game.press('f')
    game.wait(500)
    expect(game.result()).toMatchObject({ arrivals: 1, errors: 0 })
  })

  it('wirft einen Gegner mit jedem Treffer zurück', () => {
    const game = startRun([word('kajak')])
    game.wait(6000)
    const before = game.run.snapshot().enemies[0].distance
    game.press('k', 0)
    expect(game.run.snapshot().enemies[0].distance).toBeGreaterThan(before + 10)
  })

  it('hält eine Sonde mit neuer Taste an, bis der erste Treffer sitzt, und verzeiht Fehlgriffe', () => {
    const game = startRun([teach('d')])
    expect(game.effects.find((effect) => effect.type === 'say')).toMatchObject({ id: 1, slot: 'teach', vars: { char: 'd', presses: 2 } })
    game.spoken()
    expect(names(game.wait(30000), 'sfx')).toEqual([])
    expect(names(game.press('s'), 'sfx')).toEqual(['error'])
    expect(game.run.snapshot().shield).toBe(100)
    game.press('d')
    expect(game.learner.keys.d.introduced).toBe(false)
    expect(names(game.press('d'), 'sfx')).toContain('kill')
    expect(game.learner.keys.d.introduced).toBe(true)
  })

  it('sagt unsichere Tasten an und hält die Welle bei gefallenem Schild an', () => {
    const game = startRun([drones(['f'], 1)])
    expect(game.effects.find((effect) => effect.type === 'say')).toMatchObject({ slot: 'letter', vars: { char: 'f' }, keep: true })
    for (let i = 0; i < 30 && !game.run.snapshot().needsRestart; i++) game.press('k')
    const distance = game.run.snapshot().enemies[0].distance
    expect(game.wait(20000).filter((effect) => effect.type !== 'say')).toEqual([])
    expect(game.run.snapshot().enemies[0].distance).toBe(distance)
  })

  it('schickt zwei Sonden gleichzeitig; die Reihenfolge wählt der Spieler', () => {
    const game = startRun([drones(['f', 'j'], 2, 2)])
    expect(names(game.wait(50), 'say')).toEqual(['twoAtOnce'])
    const [first, second] = game.run.snapshot().enemies.map((enemy) => enemy.text)
    expect([first, second].sort()).toEqual(['f', 'j'])
    expect(names(game.press(second), 'sfx')).toContain('kill')
    expect(game.run.snapshot().enemies.map((enemy) => enemy.text)).toEqual([first])
    game.press(first)
    game.wait(500)
    expect(game.result()).toMatchObject({ hits: 2, errors: 0 })
  })

  it('lässt eine Ansage ausreden, bevor die nächste Sonde genannt wird', () => {
    const game = startRun([drones(['f', 'j'], 2, 2)], { said: ['twoAtOnce'] })
    expect(names(game.wait(3000), 'say')).toEqual([])
    expect(game.run.snapshot().enemies.length).toBe(2)
    expect(names(game.spoken(), 'say')).toEqual(['letter'])
  })

  it('schickt Wörter immer einzeln, auch wenn die Welle zwei Gegner erlaubt', () => {
    const game = startRun([{ kind: 'wave', maxActive: 2, spawns: [wordSpawn('kalk'), wordSpawn('das'), { type: 'drone', keys: ['f'] }] }])
    game.wait(3000)
    expect(game.run.snapshot().enemies.map((enemy) => enemy.text)).toEqual(['kalk'])
    game.type('kalk')
    game.wait(1000)
    expect(game.run.snapshot().enemies.map((enemy) => enemy.text)).toEqual(['das'])
    expect(names(game.effects, 'say')).not.toContain('twoAtOnce')
  })

  it('lädt mit Abschüssen den Impuls, der mit der Leertaste alles im Anflug abräumt', () => {
    const kills = mechanics.impulse.killsToCharge
    const game = startRun([drones(['f'], kills), drones(['f', 'j'], 2, 2)], { said: ['twoAtOnce', 'impulseLesson'] })
    expect(names(game.press(SPACE), 'sfx')).toEqual(['dry'])
    let last = []
    for (let i = 0; i < kills; i++) { last = game.press('f'); game.wait(900) }
    expect(names(last, 'sfx')).toContain('charged')
    expect(names(last, 'say')).toEqual([])
    expect(game.run.snapshot()).toMatchObject({ charged: true, kind: 'wave' })
    expect(game.run.snapshot().enemies.length).toBe(2)
    expect(names(game.press(SPACE), 'sfx')).toEqual(['impulse'])
    expect(game.run.snapshot()).toMatchObject({ charged: false, enemies: [] })
    game.wait(500)
    expect(game.result()).toBeDefined()
  })

  it('führt den ersten geladenen Impuls ein: Der Anflug steht, bis die Leertaste ihn abgefeuert hat', () => {
    const kills = mechanics.impulse.killsToCharge
    const game = startRun([drones(['f'], kills + 2)], { said: ['twoAtOnce'] })
    let last = []
    for (let i = 0; i < kills; i++) { last = game.press('f'); game.wait(900) }
    expect(names(last, 'say')).toEqual(['impulseLesson'])
    expect(names(last, 'flag')).toContain('said:impulseLesson')
    const held = game.run.snapshot().enemies
    expect(held.length).toBe(1)
    game.wait(mechanics.enemies.droneApproachMs * 2)
    expect(game.run.snapshot().enemies[0].distance).toBe(held[0].distance)
    expect(game.run.snapshot().shield).toBe(100)
    const wrong = [game.press('f'), game.press('f'), game.press('f')].flat()
    expect(names(wrong, 'sfx')).toEqual(['dry', 'dry', 'dry'])
    expect(names(wrong, 'say')).toEqual(['impulseTry'])
    const fired = game.press(SPACE)
    expect(names(fired, 'sfx')).toEqual(['impulse'])
    expect(names(fired, 'say')).toEqual(['impulseLearned'])
    expect(names(game.spoken(), 'sfx')).toEqual(['chargedIdle'])
    game.wait(3000)
    expect(game.run.snapshot().enemies.length).toBe(1)
    game.press('f')
    game.wait(1000)
    expect(game.result()).toMatchObject({ errors: 0, arrivals: 0 })
  })

  it('erinnert mit einem Geräusch an den geladenen Impuls, dringlicher, wenn etwas nah ist', () => {
    const kills = mechanics.impulse.killsToCharge
    const game = startRun([drones(['f'], kills), drones(['f', 'j'], 2, 2)], { said: ['twoAtOnce', 'impulseLesson'] })
    for (let i = 0; i < kills; i++) { game.press('f'); game.wait(900) }
    expect(game.run.snapshot().charged).toBe(true)
    const heard = []
    for (let i = 0; i < 400 && !heard.includes('chargedUrgent'); i++) heard.push(...names(game.wait(100), 'sfx'))
    expect(heard).toContain('chargedIdle')
    expect(heard).toContain('chargedUrgent')
    game.press(SPACE)
    expect(names(game.wait(mechanics.impulse.remindEveryMs * 2), 'sfx')).not.toContain('chargedIdle')
  })

  it('lässt Jäger schneller anfliegen und kündigt sie beim ersten Mal an', () => {
    const slow = startRun([word('kajak')])
    const fast = startRun([{ kind: 'wave', spawns: [{ ...wordSpawn('kajak'), fast: true }] }])
    expect(names(fast.effects, 'sfx')).toEqual(['spawnFast'])
    expect(names(fast.effects, 'say')).toEqual(['fastIntro'])
    expect(names(fast.spoken(), 'say')).toEqual(['word'])
    slow.wait(5000); fast.wait(5000)
    expect(fast.run.snapshot().enemies[0].distance).toBeLessThan(slow.run.snapshot().enemies[0].distance - 5)
  })

  it('lässt im Schlusskampf einen Gegenspieler nach einem Einschlag spotten', () => {
    const game = startRun([drones(['f'], 1)], { taunts: true, rng: () => 0 })
    expect(names(game.wait(mechanics.enemies.droneApproachMs + 200), 'say')).toContain('tauntImpact')
  })
})

describe('Wiederholung bei Stille', () => {
  const idle = mechanics.timing.idleRepeatMs + 100

  it('sagt eine neue Taste erst nach dem Ende der Ansage erneut an', () => {
    const game = startRun([teach('d')])
    expect(names(game.wait(idle * 2), 'say')).toEqual([])
    game.spoken()
    expect(names(game.wait(idle), 'say')).toEqual(['teach'])
  })

  it('nennt das Wort noch einmal', () => {
    const game = startRun([word('das')])
    game.spoken()
    expect(names(game.wait(idle), 'say')).toEqual(['word'])
    expect(game.run.snapshot().shield).toBe(100)
  })

  it('schickt das Signal im Seitentest erneut', () => {
    const game = startRun([{ kind: 'sideTest' }])
    game.spoken()
    expect(game.wait(idle)).toEqual([{ type: 'signal', side: 'left' }])
  })

  it('erinnert bei zusammengebrochenem Schild an den Griff statt an das Wort', () => {
    const game = startRun([word('das')])
    for (let i = 0; i < 30 && !game.run.snapshot().needsRestart; i++) game.press('k')
    expect(names(game.wait(idle), 'say')).toEqual(['shieldDown'])
  })
})

describe('Nachladen', () => {
  it('verlangt F und J gleichzeitig', () => {
    const game = startRun([{ kind: 'reload', explain: true }])
    expect(names(game.effects, 'sfx')).toEqual(['empty'])
    expect(names(game.effects, 'say')).toEqual(['reloadFirst'])
    expect(game.press('f')).toEqual([])
    expect(game.press('j')).toEqual([])
    expect(names(game.press('a'), 'sfx')).toEqual(['dry'])
    const done = game.chord()
    expect(names(done, 'sfx')).toEqual(['reload'])
    expect(done).toContainEqual({ type: 'flag', name: 'reloadTaught', value: true })
    game.wait(600)
    expect(game.result()).toBeDefined()
  })

  it('sagt den Griff sofort an und erinnert nach Zögern noch einmal', () => {
    const game = startRun([{ kind: 'reload' }])
    expect(names(game.effects, 'say')).toEqual(['reloadHint'])
    expect(names(game.wait(mechanics.timing.idleRepeatMs + 100), 'say')).toEqual(['reloadHint'])
  })
})

describe('Systemcheck', () => {
  const answer = (game, char) => { game.press(char); game.wait(600) }

  it('bestätigt richtig sitzende Seiten', () => {
    const game = startRun([{ kind: 'sideTest' }])
    game.spoken()
    expect(game.effects.at(-1)).toEqual({ type: 'signal', side: 'left' })
    answer(game, 's')
    expect(game.effects.at(-1)).toEqual({ type: 'signal', side: 'right' })
    expect(names(game.press('l'), 'say')).toEqual(['sideOk'])
    expect(game.effects.some((effect) => effect.type === 'setting')).toBe(false)
  })

  it('dreht vertauschte Seiten um', () => {
    const game = startRun([{ kind: 'sideTest' }])
    game.spoken()
    answer(game, 'l')
    const verdict = game.press('s')
    expect(verdict).toContainEqual({ type: 'setting', name: 'swapSides', toggle: true })
    expect(names(verdict, 'say')).toEqual(['sideSwapped'])
  })

  it('fragt bei widersprüchlichen Antworten einmal nach und gibt dann auf', () => {
    const game = startRun([{ kind: 'sideTest' }])
    game.spoken()
    answer(game, 's')
    expect(names(game.press('s'), 'say')).toEqual(['sideUnclear'])
    game.spoken()
    answer(game, 'l')
    expect(names(game.press('l'), 'say')).toEqual(['sideGiveUp'])
  })

  it('bleibt beim Hörtest stumm und merkt sich ein fremdes Tastenecho', () => {
    for (const [answerKey, heard, verdict] of [[ENTER, true, 'echoYes'], [SPACE, false, 'echoNo']]) {
      const game = startRun([{ kind: 'echoTest' }])
      game.spoken()
      const during = [...game.press('a'), ...game.press('s'), ...game.press('d')]
      expect(during).toEqual([])
      expect(names(game.wait(1300), 'say')).toEqual(['echoQuestion'])
      const answered = game.press(answerKey)
      expect(answered).toContainEqual({ type: 'flag', name: 'echoHeard', value: heard })
      expect(names(answered, 'say')).toEqual([verdict])
      expect(game.spoken()).toContainEqual({ type: 'flag', name: 'checked', value: true })
    }
  })

  it('stellt die Frage erst, wenn Ruhe ist, und wiederholt sie nach einer falschen Taste', () => {
    const game = startRun([{ kind: 'echoTest' }])
    game.spoken()
    const typing = []
    for (const char of 'asdfjk') typing.push(...game.press(char, 300))
    expect(typing).toEqual([])
    expect(names(game.wait(1300), 'say')).toEqual(['echoQuestion'])
    expect(names(game.press('k'), 'say')).toEqual(['echoQuestion'])
    expect(game.effects.some((effect) => effect.type === 'flag')).toBe(false)
    expect(names(game.press(SPACE), 'say')).toEqual(['echoNo'])
  })

  it('wiederholt Aufforderung und Frage, wenn nichts passiert', () => {
    const idle = mechanics.timing.idleRepeatMs + 100
    const game = startRun([{ kind: 'echoTest' }])
    expect(names(game.wait(idle), 'say')).toEqual([])
    game.spoken()
    expect(names(game.wait(idle), 'say')).toEqual(['echoAgain'])
    game.spoken()
    game.type('asd')
    expect(names(game.wait(1300), 'say')).toEqual(['echoQuestion'])
    expect(names(game.wait(idle), 'say')).toEqual([])
    game.spoken()
    expect(names(game.wait(idle), 'say')).toEqual(['echoQuestion'])
  })
})

describe('Blitzrunde', () => {
  const blitz = { kind: 'blitz', keys: ['f', 'j', 'd', 'k'], seconds: 20 }
  const currentTarget = (game) => game.effects.filter((effect) => effect.type === 'tone' && effect.role === 'target').at(-1).char

  it('lässt Ziele mit dem Ton ihrer Taste anklingen und wird bei Treffern schneller', () => {
    const game = startRun([blitz], { type: 'blitz' })
    game.spoken()
    for (let i = 0; i < 300 && !game.result(); i++) {
      game.press(currentTarget(game), 150)
      game.wait(300)
    }
    const result = game.result()
    expect(result.targets).toBeGreaterThan(20)
    expect(result.cleanTargets).toBe(result.targets)
    expect(result.grade).toBe('S')
    expect(game.learner.blitzWindowMs).toBeLessThan(mechanics.blitz.startWindowMs)
    expect(game.learner.blitzWindowMs).toBeGreaterThanOrEqual(mechanics.blitz.minWindowMs)
  })

  it('beginnt jede Runde gemächlicher, als die letzte endete, und nie unter dem kürzesten Fenster', () => {
    const { minWindowMs, roundStartFactor } = mechanics.blitz
    for (const [left, start] of [[1500, 1500 * roundStartFactor], [300, minWindowMs * roundStartFactor]]) {
      const game = startRun([blitz], { type: 'blitz', learner: { ...createLearnerState(), blitzWindowMs: left } })
      game.spoken()
      game.wait(start - 100)
      expect(game.effects.some((effect) => effect.name === 'impact')).toBe(false)
      game.wait(200)
      expect(game.effects.some((effect) => effect.name === 'impact')).toBe(true)
    }
  })

  it('lässt verpasste Ziele einschlagen, gibt danach mehr Zeit und endet trotzdem regulär', () => {
    const game = startRun([{ ...blitz, seconds: 60 }], { type: 'blitz' })
    game.spoken()
    const missed = game.wait(mechanics.blitz.startWindowMs + 50)
    expect(names(missed, 'sfx')).toContain('impact')
    expect(missed.filter((effect) => effect.role === 'target').length).toBe(2)
    expect(game.run.snapshot().shield).toBe(100 - mechanics.shield.timeoutDamage)
    game.wait(45000)
    expect(game.run.snapshot().needsRestart).toBe(true)
    game.chord()
    game.wait(30000)
    expect(game.result()).toMatchObject({ grade: 'D', collapses: 1 })
    expect(game.learner.blitzWindowMs).toBeGreaterThan(mechanics.blitz.startWindowMs)
  })

  it('sagt sichere Tasten nicht mehr an und nennt sie erst nach einem Fehlgriff', () => {
    const learner = createLearnerState()
    for (const char of blitz.keys) learner.keys[char] = { samples: 40, accuracy: 0.97, reactionMs: 400, introduced: true }
    const game = startRun([blitz], { type: 'blitz', learner })
    const first = game.spoken()
    expect(names(first, 'say')).toEqual([])
    const target = currentTarget(game)
    const wrong = blitz.keys.find((char) => char !== target)
    expect(game.press(wrong)).toContainEqual({ type: 'say', id: null, slot: 'letter', vars: { char: target } , keep: false })
  })
})
