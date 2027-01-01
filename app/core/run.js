// Ein Run als Schrittfolge. Nimmt Tasten, Zeit und Sprach-Enden entgegen und liefert Effekte
// (Ansage-Platzhalter, Töne, Geräusche) zurück. Kennt weder Browser noch Storytexte.

import * as learn from './learner.js'

const RECENT_WORDS = 4
const ECHO_QUIET_MS = 1200
const MAX_TICK_MS = 100

export function createRun({ plan, learner, layout, mechanics, rng }) {
  const { shield: shieldRules, combo: comboRules, score: scoreRules, timing, hints, grades } = mechanics
  const { blitz: blitzRules, enemies: enemyRules, impulse: impulseRules } = mechanics
  const anchorCodes = layout.anchors.map(layout.codeOf)
  const isBlitz = plan.level.type === 'blitz'
  const isTutorial = plan.level.type === 'tutorial'
  const alreadySaid = new Set(plan.said)

  const state = {
    shield: shieldRules.max,
    comboPoints: 0,
    multiplier: 1,
    bestMultiplier: 1,
    score: 0,
    par: 0,
    parPoints: 0,
    hits: 0,
    errors: 0,
    targets: 0,
    cleanTargets: 0,
    collapses: 0,
    arrivals: 0,
    errorsInARow: 0,
    charge: 0,
    remindAt: null,
    chargedUnused: false,
    impulsesFired: 0,
    needsRestart: false,
    done: false,
  }
  const view = { text: '', position: 0, pressed: '', pressedCorrect: true, enemies: [] }
  const held = new Set()
  const recentWords = []

  let effects = []
  let stepIndex = -1
  let step = null
  let local = {}
  let advanceAt = null
  let waitingSay = null
  let sayCount = 0
  let idleSince = 0

  const emit = (effect) => effects.push(effect)
  const tone = (char, role, delay = 0, gain = 1) => emit({ type: 'tone', char, role, delay, gain })
  const sfx = (name, char = null, delay = 0) => emit({ type: 'sfx', name, char, delay })
  const flag = (name, value = true) => emit({ type: 'flag', name, value })

  // keep: Ansage läuft weiter, während getippt wird
  function say(slot, vars = {}, wait = false, keep = false) {
    const id = wait ? ++sayCount : null
    if (wait) waitingSay = id
    emit({ type: 'say', id, slot, vars, keep })
  }

  // Erklärung, die im ganzen Spielstand nur einmal fällt
  function sayOnce(slot, wait = false) {
    if (alreadySaid.has(slot)) return false
    alreadySaid.add(slot)
    flag(`said:${slot}`)
    say(slot, {}, wait)
    return true
  }

  function next(now) {
    stepIndex += 1
    step = plan.steps[stepIndex]
    local = {}
    advanceAt = null
    waitingSay = null
    idleSince = now
    Object.assign(view, { text: '', position: 0, enemies: [] })
    handlers[step.kind].enter(now)
  }

  const advanceAfter = (now, ms) => { advanceAt = now + ms }
  const chordPressed = (code) => anchorCodes.includes(code) && anchorCodes.every((anchor) => held.has(anchor))

  function setMultiplier(pointsPerStep) {
    const before = state.multiplier
    state.multiplier = Math.min(comboRules.maxMultiplier, 1 + Math.floor(state.comboPoints / pointsPerStep))
    state.bestMultiplier = Math.max(state.bestMultiplier, state.multiplier)
    if (state.multiplier > before) sfx('comboUp')
  }

  function breakCombo() {
    if (state.multiplier > 1) sfx('comboBreak')
    state.comboPoints = 0
    state.multiplier = 1
  }

  function damage(amount) {
    state.shield = Math.max(0, state.shield - amount * learner.difficulty)
    if (state.shield > 0) return false
    state.needsRestart = true
    sfx('collapse')
    say('shieldDown')
    return true
  }

  // Zusammengebrochener Schild: nur der Griff auf beide Kerben fährt ihn wieder hoch
  function handleRestart(key, now) {
    if (!chordPressed(key.code)) {
      if (!anchorCodes.includes(key.code)) sfx('dry')
      return
    }
    state.needsRestart = false
    state.collapses += 1
    state.shield = shieldRules.restart
    sfx('reload')
    handlers[step.kind].prompt(now)
  }

  function spokenHint(wrongCount, pressedChar, expectedChar) {
    if (wrongCount >= hints.letterAfterErrors || (wrongCount >= hints.directionAfterErrors && !pressedChar)) {
      say('hintLetter', { char: expectedChar })
    } else if (wrongCount >= hints.directionAfterErrors) {
      say('hintDirection', { from: pressedChar, to: expectedChar })
    }
  }

  function showPress(key, correct) {
    view.pressed = key.char ?? key.code
    view.pressedCorrect = correct
  }

  function isEvenRhythm(intervals) {
    if (intervals.length < 2) return false
    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length
    const variance = intervals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / intervals.length
    return Math.sqrt(variance) / mean <= comboRules.flowVariation
  }

  function addPar(length) {
    const multiplier = Math.min(comboRules.maxMultiplier, 1 + Math.floor(state.parPoints / comboRules.pointsPerStepMission))
    state.par += length * (scoreRules.hit + scoreRules.killPerLetter) * multiplier
    state.parPoints += 1
  }

  // ---- Welle: Gegner fliegen an, jeder klingt mit dem Ton seiner nächsten Taste ----

  const nextChar = (enemy) => enemy.chars[enemy.position]
  const nearestFirst = (a, b) => a.distance - b.distance
  const proximity = (enemy) => 1 - Math.max(0, Math.min(1, enemy.distance))
  const focusedEnemy = () => [...local.enemies].sort(nearestFirst)[0]

  function approachMs(kind, length) {
    const base = kind === 'word' ? enemyRules.wordApproachMs + length * enemyRules.wordApproachPerLetterMs : enemyRules.droneApproachMs
    return base / (learner.difficulty * (step.speed ?? 1))
  }

  function pickItem(spec) {
    const taken = local.enemies.map(nextChar)
    if (spec.type === 'teach') return { text: spec.char.repeat(spec.presses), spell: false }
    if (spec.type === 'drone') {
      const free = spec.keys.filter((char) => !taken.includes(char))
      local.lastDrone = learn.pickKey(learner, free.length ? free : spec.keys, { rng, avoid: local.lastDrone })
      return { text: local.lastDrone, spell: false }
    }
    // Zwei Wörter gleichzeitig beginnen nie mit derselben Taste
    const distinct = spec.pool.filter((entry) => !taken.includes(entry.text[0]))
    const item = learn.pickWord(learner, distinct.length ? distinct : spec.pool, { rng, avoid: recentWords, prefer: spec.prefer })
    recentWords.push(item.text)
    if (recentWords.length > RECENT_WORDS) recentWords.shift()
    return item
  }

  function createEnemy(spec, now) {
    const item = pickItem(spec)
    const chars = [...item.text]
    const pace = spec.fast ? enemyRules.fastFactor : 1
    return {
      kind: spec.type,
      item,
      chars,
      position: 0,
      distance: 1,
      fast: Boolean(spec.fast),
      speed: pace / approachMs(spec.type, chars.length),
      // Eine Sonde mit neuer Taste wartet, bis der erste Treffer sitzt
      waits: spec.type === 'teach',
      nextPulseAt: now + enemyRules.pulseAfterHitMs,
      spawnedAt: now,
      lastAt: null,
      firstTry: true,
      flawless: true,
      wrongHere: 0,
      intervals: [],
      announced: false,
      guided: false,
    }
  }

  function announce(enemy, now) {
    if (enemy.kind === 'teach') return say('teach', { char: enemy.chars[0], presses: enemy.chars.length }, true)
    if (enemy.kind === 'word') return say('word', enemy.item, true, true)
    if (now >= local.chatterUntil && !learn.isSure(learner, nextChar(enemy))) say('letter', { char: nextChar(enemy) }, true, true)
  }

  function spawnEnemy(now) {
    const enemy = createEnemy(local.queue.shift(), now)
    local.enemies.push(enemy)
    local.spawnAt = null
    sfx(enemy.fast ? 'spawnFast' : 'spawn', enemy.chars[0])
    if (enemy.fast) sayOnce('fastIntro', true)
    if (local.enemies.length === 2 && !alreadySaid.has('twoAtOnce')) explainTwoAtOnce()
    else announceNext(now)
  }

  function explainTwoAtOnce() {
    alreadySaid.add('twoAtOnce')
    flag('said:twoAtOnce')
    say('twoAtOnce', {}, true)
  }

  // Ansagen fallen sich nicht ins Wort: die nächste kommt, wenn die laufende zu Ende ist
  function announceNext(now) {
    if (waitingSay !== null) return
    const enemy = local.enemies.find((candidate) => !candidate.announced)
    if (!enemy) return
    enemy.announced = true
    announce(enemy, now)
  }

  // Gleichzeitig kommen nur Sonden mit einer einzelnen Taste; Wörter und neue Tasten immer allein
  function maySpawn(now) {
    if (!local.queue.length || (local.spawnAt !== null && now < local.spawnAt)) return false
    const onlyDrones = local.queue[0].type === 'drone' && local.enemies.every((enemy) => enemy.kind === 'drone')
    return local.enemies.length < (onlyDrones ? step.maxActive ?? 1 : 1)
  }

  // Ein Wort erklingt als schnelle Tonfolge seiner noch fehlenden Tasten.
  // Erst nach einem Fehler führt wie bei Sonden der einzelne Ton der nächsten Taste.
  const playsMelody = (enemy) => enemy.kind === 'word' && !enemy.guided

  function pulse(enemy, now) {
    const near = proximity(enemy)
    const gain = enemyRules.pulseGainFar + (1 - enemyRules.pulseGainFar) * near
    const chars = playsMelody(enemy) ? enemy.chars.slice(enemy.position) : [nextChar(enemy)]
    chars.forEach((char, index) => tone(char, 'target', (index * enemyRules.melodyStepMs) / 1000, gain))
    const interval = enemyRules.pulseFarMs - (enemyRules.pulseFarMs - enemyRules.pulseNearMs) * near
    enemy.nextPulseAt = now + Math.max(interval, chars.length * enemyRules.melodyStepMs + (chars.length > 1 ? enemyRules.melodyGapMs : 0))
  }

  // Stehender Anflug: Die Gegner bleiben hörbar, kommen aber nicht näher
  function pulseWhileHeld(now) {
    for (const enemy of local.enemies) if (now >= enemy.nextPulseAt) pulse(enemy, now)
  }

  function arrive(enemy) {
    state.arrivals += 1
    enemy.distance = enemyRules.bounceTo
    enemy.flawless = false
    sfx('impact', nextChar(enemy))
    breakCombo()
    if (!damage(shieldRules.arrivalDamage) && plan.taunts && rng() < enemyRules.tauntChance) say('tauntImpact', { pick: rng() })
  }

  function removeEnemy(enemy, now) {
    local.enemies.splice(local.enemies.indexOf(enemy), 1)
    local.spawnAt = now + enemyRules.spawnGapMs
    if (local.enemies.length) {
      focusedEnemy().announced = false
      announceNext(now)
    } else if (!local.queue.length) advanceAfter(now, timing.afterWordMs)
  }

  // Liefert true, wenn der Impuls gerade voll geworden ist
  function addCharge() {
    if (state.charge >= impulseRules.killsToCharge) return false
    state.charge += 1
    if (state.charge < impulseRules.killsToCharge) return false
    sfx('charged')
    return true
  }

  // Erster geladener Impuls im Spielstand: Der Anflug steht still, bis die Leertaste ihn abgefeuert hat.
  // Ist nichts im Anflug, kommt der nächste Gegner vor, damit es etwas wegzufegen gibt.
  function startImpulseLesson(now) {
    if (!sayOnce('impulseLesson', true)) return
    local.lesson = 'try'
    local.lessonWrong = 0
    advanceAt = null
    if (local.enemies.length || !local.queue.length || local.queue[0].type === 'teach') return
    const enemy = createEnemy(local.queue.shift(), now)
    enemy.announced = true
    local.enemies.push(enemy)
    sfx(enemy.fast ? 'spawnFast' : 'spawn', enemy.chars[0])
  }

  function impulseLessonKey(key, now) {
    if (local.lesson === 'learned') return endImpulseLesson(now)
    if (key.code !== 'Space') {
      sfx('dry')
      local.lessonWrong += 1
      if (local.lessonWrong % impulseRules.lessonHintAfterKeys === 0) say('impulseTry')
      return
    }
    fireImpulse(now)
    advanceAt = null
    local.lesson = 'learned'
    say('impulseLearned', {}, true)
  }

  // Zum Schluss erklingt die Erinnerung, die der Satz davor ankündigt
  function endImpulseLesson(now) {
    local.lesson = null
    sfx('chargedIdle')
    local.spawnAt = now + impulseRules.lessonResumeMs
    if (local.enemies.length) announceNext(now)
    else if (!local.queue.length) advanceAfter(now, impulseRules.lessonResumeMs)
  }

  function destroy(enemy, now) {
    const last = enemy.chars.at(-1)
    sfx('kill', last)
    sfx('loot', last)
    state.score += scoreRules.killPerLetter * enemy.chars.length * state.multiplier
    addPar(enemy.chars.length)
    if (enemy.kind === 'teach') learn.markIntroduced(learner, last)
    if (enemy.flawless) {
      state.comboPoints += isEvenRhythm(enemy.intervals) ? 2 : 1
      state.shield = Math.min(shieldRules.max, state.shield + shieldRules.flawlessRegen)
      setMultiplier(comboRules.pointsPerStepMission)
    }
    const charged = addCharge()
    removeEnemy(enemy, now)
    if (charged) startImpulseLesson(now)
  }

  function hitEnemy(enemy, now) {
    const char = nextChar(enemy)
    tone(char, 'hit')
    state.hits += 1
    state.errorsInARow = 0
    state.score += scoreRules.hit * state.multiplier
    if (enemy.firstTry) {
      const sinceMs = now - (enemy.lastAt ?? enemy.spawnedAt)
      const isWordStart = enemy.kind === 'word' && enemy.lastAt === null
      learn.recordKey(learner, char, { correct: true, reactionMs: isWordStart ? null : sinceMs })
      if (enemy.kind === 'word' && enemy.lastAt !== null) {
        learn.recordPair(learner, enemy.chars[enemy.position - 1], char, sinceMs)
        enemy.intervals.push(sinceMs)
      }
    }
    Object.assign(enemy, {
      lastAt: enemy.firstTry ? now : null,
      firstTry: true,
      wrongHere: 0,
      waits: false,
      position: enemy.position + 1,
      distance: Math.min(1, enemy.distance + enemyRules.knockback),
      nextPulseAt: now + (playsMelody(enemy) ? enemyRules.melodyAfterHitMs : enemyRules.pulseAfterHitMs),
    })
    local.stumbleUntil = null
    if (enemy.position === enemy.chars.length) destroy(enemy, now)
  }

  // Nach einem Fehler kosten weitergetippte falsche Tasten nichts, bis kurz Ruhe ist
  function missEnemy(enemy, key, now) {
    const expected = nextChar(enemy)
    sfx('error')
    tone(expected, 'hint', timing.hintDelay)
    state.errors += 1
    state.errorsInARow += 1
    if (enemy.firstTry) learn.recordKey(learner, expected, { correct: false })
    Object.assign(enemy, { firstTry: false, flawless: false, guided: true, wrongHere: enemy.wrongHere + 1 })
    breakCombo()
    if (!enemy.waits && damage(shieldRules.errorDamage)) return
    Object.assign(local, { stumbleUntil: now + timing.stumbleQuietMs, swallowed: 0 })
    if (state.errorsInARow >= hints.anchorAfterErrors) {
      state.errorsInARow = 0
      say('anchorReminder')
    } else spokenHint(enemy.wrongHere, key.char, expected)
  }

  // Wer über den Fehler hinweggetippt hat, hört danach, wo es weitergeht
  function endStumble(now) {
    if (local.stumbleUntil === null || now < local.stumbleUntil) return
    local.stumbleUntil = null
    const enemy = focusedEnemy()
    if (!local.swallowed || !enemy) return
    tone(nextChar(enemy), 'hint')
    say('resumeAt', { char: nextChar(enemy) })
  }

  // Spezialwaffe: räumt alles im Anflug ab, nur Sonden mit neuer Taste nicht
  function fireImpulse(now) {
    if (state.charge < impulseRules.killsToCharge) return sfx('dry')
    state.charge = 0
    state.remindAt = null
    state.impulsesFired += 1
    sfx('impulse')
    for (const enemy of local.enemies.filter((candidate) => candidate.kind !== 'teach')) {
      state.score += scoreRules.hit * (enemy.chars.length - enemy.position) * state.multiplier
      removeEnemy(enemy, now)
    }
  }

  // Geladener Impuls: leises Aufladegeräusch in Abständen, dringlicher, sobald etwas nah ist
  function remindOfImpulse(now) {
    if (state.charge < impulseRules.killsToCharge) return
    state.chargedUnused = true
    state.remindAt ??= now + impulseRules.remindEveryMs
    const targets = local.enemies.filter((enemy) => enemy.kind !== 'teach')
    const close = targets.filter((enemy) => enemy.distance < impulseRules.urgentDistance)
    const newlyClose = close.filter((enemy) => !enemy.impulseWarned)
    for (const enemy of newlyClose) enemy.impulseWarned = true
    if (!newlyClose.length && (now < state.remindAt || !targets.length)) return
    state.remindAt = now + impulseRules.remindEveryMs
    sfx(close.length ? 'chargedUrgent' : 'chargedIdle')
  }

  function showEnemies() {
    view.enemies = local.enemies.map((enemy) => ({
      text: enemy.item.text,
      position: enemy.position,
      distance: Math.round(Math.max(0, enemy.distance) * 100),
    }))
  }

  function spawnTarget(now) {
    if (now >= local.endsAt) {
      learner.blitzWindowMs = local.windowMs
      next(now)
      return
    }
    const char = learn.pickKey(learner, step.keys, { rng, avoid: local.lastChar })
    const announced = !learn.isSure(learner, char)
    local.lastChar = char
    local.spawnAt = null
    local.target = {
      char,
      announced,
      firstTry: true,
      at: now,
      deadline: now + local.windowMs,
      pulses: blitzRules.pulses.map((share) => now + share * local.windowMs),
    }
    state.targets += 1
    view.text = char
    tone(char, 'target')
    if (announced) say('letter', { char })
  }

  function startBlitz(now) {
    local.phase = 'run'
    local.endsAt = now + step.seconds * 1000
    spawnTarget(now)
  }

  const handlers = {
    say: {
      enter() { say(step.slot, step.vars, true) },
      spoken(now) { this.finish(now) },
      key(key, now) { this.finish(now) },
      finish(now) {
        if (step.once) flag(`said:${step.slot}`)
        next(now)
      },
    },

    sideTest: {
      enter() {
        Object.assign(local, { phase: 'intro', round: 0, answers: [] })
        say('sideIntro', {}, true)
      },
      send(now) {
        local.phase = 'signal'
        local.side = local.answers.length === 0 ? 'left' : 'right'
        emit({ type: 'signal', side: local.side })
      },
      spoken(now) {
        if (local.phase === 'intro') this.send(now)
        else next(now)
      },
      key(key, now) {
        if (local.phase === 'intro') return this.send(now)
        if (local.phase === 'verdict') return next(now)
        const physical = layout.keyByCode(key.code)
        if (local.phase !== 'signal' || !physical) return
        sfx('press')
        local.answers.push((physical.hand === 'L' ? 'left' : 'right') === local.side)
        if (local.answers.length < 2) {
          local.phase = 'gap'
          local.sendAt = now + 500
          return
        }
        const [first, second] = local.answers
        local.phase = 'verdict'
        if (first && second) return say('sideOk', {}, true)
        if (!first && !second) {
          emit({ type: 'setting', name: 'swapSides', toggle: true })
          return say('sideSwapped', {}, true)
        }
        if (local.round > 0) return say('sideGiveUp', {}, true)
        Object.assign(local, { phase: 'intro', round: 1, answers: [] })
        say('sideUnclear', {}, true)
      },
      tick(now) {
        if (local.phase === 'gap' && now >= local.sendAt) this.send(now)
      },
      prompt(now) { if (local.phase === 'signal') this.send(now) },
    },

    echoTest: {
      enter() {
        Object.assign(local, { phase: 'intro', presses: 0, askAt: null })
        say('echoIntro', {}, true)
      },
      spoken(now) {
        if (local.phase === 'intro') local.phase = 'listen'
        else if (local.phase === 'verdict') this.finish(now)
      },
      // Während des Hörtests bleibt das Spiel stumm, damit ein fremdes Tastenecho auffällt
      key(key, now) {
        if (local.phase === 'verdict') return this.finish(now)
        if (local.phase === 'question') {
          if (key.code !== 'Enter' && key.code !== 'Space') return this.prompt()
          const heard = key.code === 'Enter'
          flag('echoHeard', heard)
          local.phase = 'verdict'
          return say(heard ? 'echoYes' : 'echoNo', {}, true)
        }
        local.phase = 'listen'
        if (key.char) local.presses += 1
        if (local.presses >= 3) local.askAt = now + ECHO_QUIET_MS
      },
      tick(now) {
        if (local.phase !== 'listen' || local.askAt === null || now < local.askAt) return
        local.phase = 'question'
        this.prompt()
      },
      prompt() {
        if (local.phase === 'question') say('echoQuestion', {}, true)
        else if (local.phase === 'listen') say('echoAgain', {}, true)
      },
      finish(now) {
        flag('checked')
        next(now)
      },
    },

    wave: {
      enter(now) {
        Object.assign(local, {
          queue: [...step.spawns],
          enemies: [],
          spawnAt: null,
          lastTickAt: now,
          lastDrone: null,
          stumbleUntil: null,
          swallowed: 0,
          lesson: null,
          chatterUntil: step.chatter ? now + enemyRules.chatterMs : 0,
        })
        if (step.finale) sfx('finale')
        if (step.chatter) say('chatter', { pick: rng() }, false, true)
        spawnEnemy(now)
        showEnemies()
      },
      prompt(now) {
        if (local.lesson) return say(local.lesson === 'try' ? 'impulseTry' : 'impulseLearned')
        const enemy = focusedEnemy()
        if (enemy) announce(enemy, now)
      },
      spoken(now) {
        if (local.lesson === 'learned') endImpulseLesson(now)
        else if (!local.lesson) announceNext(now)
      },
      key(key, now) {
        if (state.needsRestart) return handleRestart(key, now)
        if (local.lesson) impulseLessonKey(key, now)
        else if (key.code === 'Space') fireImpulse(now)
        else if (local.enemies.length) this.shoot(key, now)
        if (!local.lesson) announceNext(now)
        showEnemies()
      },
      shoot(key, now) {
        endStumble(now)
        const candidates = [...local.enemies].sort(nearestFirst)
        const enemy = candidates.find((candidate) => nextChar(candidate) === key.char)
        showPress(key, Boolean(enemy))
        if (enemy) hitEnemy(enemy, now)
        else if (local.stumbleUntil === null) missEnemy(candidates[0], key, now)
        else {
          local.swallowed += 1
          local.stumbleUntil = now + timing.stumbleQuietMs
        }
      },
      // Bei zusammengebrochenem Schild steht die Welle still
      tick(now) {
        const elapsed = Math.min(MAX_TICK_MS, now - local.lastTickAt)
        local.lastTickAt = now
        if (state.needsRestart) return
        if (local.lesson) return pulseWhileHeld(now)
        endStumble(now)
        for (const enemy of [...local.enemies]) {
          if (!enemy.waits) enemy.distance -= enemy.speed * elapsed
          if (enemy.distance <= 0) arrive(enemy)
          if (state.needsRestart) break
          if (now >= enemy.nextPulseAt) pulse(enemy, now)
        }
        if (!state.needsRestart && maySpawn(now)) spawnEnemy(now)
        remindOfImpulse(now)
        showEnemies()
      },
    },

    // Ohne Welle davor (Mission 0, Appell) nennt der Schritt seine eigene Ansage und bleibt ohne Leerklang
    reload: {
      enter() {
        local.wrong = 0
        if (!step.slot) sfx('empty')
        say(step.slot ?? (step.explain ? 'reloadFirst' : 'reloadHint'))
      },
      prompt() { say(step.hint ?? 'reloadHint') },
      key(key, now) {
        if (chordPressed(key.code)) {
          state.shield = Math.min(shieldRules.max, state.shield + shieldRules.reloadRegen)
          sfx('reload')
          if (step.explain) flag('reloadTaught')
          return advanceAfter(now, 500)
        }
        if (anchorCodes.includes(key.code)) return
        sfx('dry')
        local.wrong += 1
        if (local.wrong % 3 === 0) this.prompt()
      },
    },

    // Eine einzelne Taste ohne Gegner und Zeitdruck; back: danach der Griff auf beide Kerben
    press: {
      enter() {
        Object.assign(local, { wrong: 0, phase: 'key' })
        view.text = step.char
        if (step.slot) say(step.slot, { char: step.char })
        if (!step.toneless) tone(step.char, 'target')
      },
      prompt() {
        if (local.phase === 'back') return say('crewBack')
        say(step.slot ?? 'rollKey', { char: step.char })
        if (!step.toneless) tone(step.char, 'target')
      },
      key(key, now) {
        if (local.phase === 'back') return this.back(key, now)
        const correct = key.char === step.char
        showPress(key, correct)
        if (!correct) {
          sfx('error')
          tone(step.char, 'hint', timing.hintDelay)
          local.wrong += 1
          return spokenHint(local.wrong, key.char, step.char)
        }
        tone(step.char, 'hit')
        sfx('zap', step.char)
        state.hits += 1
        if (!step.back) return advanceAfter(now, timing.afterTargetMs)
        local.phase = 'back'
        say('crewBack')
      },
      back(key, now) {
        if (chordPressed(key.code)) {
          sfx('reload')
          return advanceAfter(now, timing.afterTargetMs)
        }
        if (anchorCodes.includes(key.code)) return
        sfx('dry')
        local.wrong += 1
        if (local.wrong % 3 === 0) say('crewGripHint')
      },
    },

    blitz: {
      repeatsWhenIdle: false,
      enter() {
        Object.assign(local, {
          phase: 'intro',
          // Jede Runde beginnt etwas gemächlicher, als die letzte endete
          windowMs: learner.blitzWindowMs
            ? Math.min(blitzRules.maxWindowMs, Math.max(blitzRules.minWindowMs, learner.blitzWindowMs) * blitzRules.roundStartFactor)
            : blitzRules.startWindowMs,
          target: null,
          spawnAt: null,
          lastChar: null,
        })
        say('blitzStart', {}, true)
      },
      spoken(now) { if (local.phase === 'intro') startBlitz(now) },
      prompt(now) {
        if (local.target) tone(local.target.char, 'target')
        else local.spawnAt = now
      },
      key(key, now) {
        if (local.phase === 'intro') return startBlitz(now)
        if (state.needsRestart) return handleRestart(key, now)
        const target = local.target
        if (!target) return
        const correct = key.char === target.char
        showPress(key, correct)
        if (!correct) {
          sfx('error')
          tone(target.char, 'hint', timing.hintDelay)
          state.errors += 1
          if (target.firstTry) learn.recordKey(learner, target.char, { correct: false })
          target.firstTry = false
          breakCombo()
          if (!target.announced) say('letter', { char: target.char })
          target.announced = true
          return
        }
        tone(target.char, 'hit')
        sfx('zap', target.char)
        state.hits += 1
        if (target.firstTry) {
          state.cleanTargets += 1
          learn.recordKey(learner, target.char, { correct: true, reactionMs: now - target.at })
        }
        const speedBonus = 1 + Math.max(0, target.deadline - now) / local.windowMs
        state.score += Math.round(scoreRules.hit * state.multiplier * speedBonus)
        state.comboPoints += 1
        setMultiplier(comboRules.pointsPerStepBlitz)
        local.windowMs = Math.max(blitzRules.minWindowMs, local.windowMs * blitzRules.onHit)
        local.target = null
        local.spawnAt = now + timing.afterTargetMs
      },
      tick(now) {
        if (local.phase !== 'run' || state.needsRestart) return
        if (local.spawnAt !== null && now >= local.spawnAt) return spawnTarget(now)
        const target = local.target
        if (!target) return
        if (target.pulses.length && now >= target.pulses[0]) {
          target.pulses.shift()
          tone(target.char, 'target')
        }
        if (now < target.deadline) return
        sfx('impact', target.char)
        if (target.firstTry) learn.recordKey(learner, target.char, { correct: false })
        breakCombo()
        local.windowMs = Math.min(blitzRules.maxWindowMs, local.windowMs * blitzRules.onTimeout)
        local.target = null
        if (!damage(shieldRules.timeoutDamage)) local.spawnAt = now + timing.afterTargetMs
      },
    },

    end: {
      enter() {
        state.done = true
        // Mission 0 hat keine Wertung und zählt immer voll
        const ratio = isTutorial ? 1 : isBlitz ? state.cleanTargets / Math.max(1, state.targets) : state.score / Math.max(1, state.par)
        const grade = isTutorial ? null : grades[plan.level.type].find(([, threshold]) => ratio >= threshold)[0]
        emit({
          type: 'end',
          result: {
            score: state.score,
            ratio,
            grade,
            hits: state.hits,
            errors: state.errors,
            targets: state.targets,
            cleanTargets: state.cleanTargets,
            collapses: state.collapses,
            arrivals: state.arrivals,
            bestMultiplier: state.bestMultiplier,
            impulseUnused: state.chargedUnused && state.impulsesFired === 0,
            shieldLeft: state.shield / shieldRules.max,
          },
        })
      },
    },
  }

  // Passiert länger nichts, kommt die aktuelle Aufforderung noch einmal
  function remindWhenIdle(handler, now) {
    const isWaitingForPlayer = waitingSay === null && advanceAt === null && !state.done
    if (!isWaitingForPlayer || handler.repeatsWhenIdle === false || now - idleSince < timing.idleRepeatMs) return
    idleSince = now
    if (state.needsRestart) say('shieldDown')
    else handler.prompt?.(now)
  }

  function collect(action) {
    effects = []
    action()
    return effects
  }

  return {
    begin: (now) => collect(() => next(now)),

    key: (key, now) => collect(() => {
      held.add(key.code)
      if (state.done || advanceAt !== null) return
      waitingSay = null
      idleSince = now
      handlers[step.kind].key?.(key, now)
    }),

    keyUp: (code) => held.delete(code),
    releaseKeys: () => held.clear(),

    spoken: (id, now) => collect(() => {
      if (id !== waitingSay) return
      waitingSay = null
      idleSince = now
      handlers[step.kind].spoken?.(now)
    }),

    tick: (now) => collect(() => {
      if (state.done) return
      if (advanceAt !== null) {
        if (now >= advanceAt) next(now)
        return
      }
      const handler = handlers[step.kind]
      handler.tick?.(now)
      remindWhenIdle(handler, now)
    }),

    // Aktuelle Aufgabe erneut ansagen, etwa nach einer Pause
    prompt: (now) => collect(() => {
      if (!state.done && advanceAt === null) handlers[step.kind].prompt?.(now)
    }),

    snapshot: () => ({
      kind: step.kind,
      ...view,
      multiplier: state.multiplier,
      shield: Math.round(state.shield),
      score: state.score,
      charged: state.charge >= impulseRules.killsToCharge,
      needsRestart: state.needsRestart,
      done: state.done,
    }),
  }
}
