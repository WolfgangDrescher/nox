// Verbindet einen Run mit Klang, Stimme und Spielstand. Hier liegen Pause, Statusansage,
// Wiederholung und der Abspann nach dem Run.

import { recordRun } from './stats.js'
import { createRun } from './run.js'
import { planRun, availableLevels, allLevels, recommendedLevel } from './planner.js'
import { adjustDifficulty, weakestKeys } from './learner.js'

const NOTICE_PAUSE_MS = 5000
const OUTRO_REPEAT_MS = 15000

export function createSession({ content, layout, story, save, persist, audio, voice, now, rng, today, onChange, onPauseRequest }) {
  let mode = 'idle'
  let modeBeforePause = null
  let run = null
  let plan = null
  let pausedAt = 0
  let pausedTotalMs = 0
  let countedUntil = 0
  let pendingSay = null
  let lastSaid = { text: '', voice: null }
  let speechStays = false
  let lastNoticeAt = -Infinity
  let outro = null
  let outroQuietSince = null
  let outroLeadUntil = null
  let openBefore = []

  const gameNow = () => now() - pausedTotalMs
  const { scrap: scrapRules, fanfare: fanfareRules } = content.mechanics
  const levelText = () => story.level(plan.level.id)

  function view() {
    return {
      mode,
      levelId: plan?.level.id ?? null,
      run: run?.snapshot() ?? null,
      weakest: weakestKeys(save.learner, 3),
      voiceLatencyMs: voice.latencyMs(),
    }
  }

  const changed = () => onChange(view())

  function countPlaytime() {
    const seconds = Math.max(0, (gameNow() - countedUntil) / 1000)
    countedUntil = gameNow()
    save.playtime[today()] = Math.round((save.playtime[today()] ?? 0) + seconds)
  }

  const speak = (line) => voice.speak(line.text, story.voiceOf(line.voice))

  function speakPending() {
    const { id } = pendingSay
    speak(pendingSay).then((reason) => {
      if (reason !== 'end' || pendingSay?.id !== id) return
      pendingSay = null
      apply(run.spoken(id, gameNow()))
    })
  }

  // Zwischenruf (Status, Wiederholung, Hinweis); danach läuft eine unterbrochene Ansage neu
  function interject(line) {
    speechStays = false
    speak(line).then((reason) => {
      if (reason !== 'end') return
      if (mode === 'run' && pendingSay) speakPending()
      if (mode === 'outro') speakOutro()
    })
  }

  // Verdrängt ein Hinweis eine Ansage, auf deren Ende der Run wartet, läuft sie danach neu
  function interrupt(line) {
    speak(line).then((reason) => {
      if (reason === 'end' && mode === 'run' && pendingSay) speakPending()
    })
  }

  function apply(effects) {
    if (!effects.length) return
    for (const effect of effects) {
      if (effect.type === 'tone') audio.keyTone(effect.char, effect.role, effect.delay, effect.gain)
      else if (effect.type === 'sfx') audio.sfx(effect.name, effect.char, effect.delay)
      else if (effect.type === 'signal') audio.signal(effect.side)
      else if (effect.type === 'say') {
        lastSaid = { text: story.line(effect.slot, effect.vars), voice: story.speaker(effect.slot, effect.vars) }
        speechStays = effect.keep
        if (effect.id === null) interrupt(lastSaid)
        else {
          pendingSay = { id: effect.id, ...lastSaid }
          speakPending()
        }
      } else if (effect.type === 'setting') {
        save.settings[effect.name] = effect.toggle ? !save.settings[effect.name] : effect.value
        audio.configure(save.settings, save.workshop.active)
        persist()
      } else if (effect.type === 'flag') {
        save.flags[effect.name] = effect.value
        persist()
      } else if (effect.type === 'end') finish(effect.result)
    }
    changed()
  }

  function start(levelId) {
    voice.cancel()
    openBefore = availableLevels(content, save).map((level) => level.id)
    plan = planRun(content, levelId, save)
    save.progress.started[levelId] = true
    run = createRun({ plan, learner: save.learner, layout, mechanics: content.mechanics, rng })
    mode = 'run'
    outro = null
    outroLeadUntil = null
    pendingSay = null
    countedUntil = gameNow()
    audio.setWorld(plan.level.world)
    audio.startAmbience()
    audio.sfx('start')
    apply(run.begin(gameNow()))
  }

  function finish(result) {
    const { id, type } = plan.level
    const isTutorial = type === 'tutorial'
    const record = save.records[id]
    const isRecord = !isTutorial && (!record || result.score > record.score)
    const firstTime = !save.progress.done[id]
    const titleBefore = story.titleOf(save.xp)

    if (isRecord) save.records[id] = { score: result.score, grade: result.grade, date: today() }
    save.progress.done[id] = true
    const scrap = scrapOf(plan.level, result)
    save.xp += scrap
    save.scrap += scrap
    if (!isTutorial) recordRun(save, id, result, today())
    if (type === 'mission') adjustDifficulty(save.learner, result)
    countPlaytime()
    persist()

    const unlocked = availableLevels(content, save).filter((level) => !openBefore.includes(level.id))
    // Enter führt zum nächsten noch nie gespielten offenen Level, sonst wiederholt es dieses; zum Tutorial führt es nie
    const unplayed = availableLevels(content, save).find((level) => level.type !== 'tutorial' && !save.progress.done[level.id])
    const nextId = unplayed?.id ?? (isTutorial ? recommendedLevel(content, save) : id)
    const summary = [story.line(isTutorial ? 'crewEnd' : type === 'blitz' ? 'blitzEnd' : 'missionEnd', result)]
    if (result.collapses) summary.push(story.line('collapses', result))
    if (result.impulseUnused) summary.push(story.line('impulseUnused'))
    const narrated = (text, lead = null) => ({ text, voice: null, lead })
    // Jeder Satz einzeln, damit die mit Aufnahme auch als Aufnahme kommen
    const lines = summary.map((text) => narrated(text))
    // Die Fanfare aus der Werkstatt geht dem Ergebnis voraus, nur nach einer guten Wertung
    if (save.workshop.active.includes(fanfareRules.item) && fanfareRules.grades.includes(result.grade)) {
      lines[0].lead = { sounds: [{ name: 'fanfare', delay: 0 }], ms: fanfareRules.ms }
    }
    lines.push(narrated(story.line('scrap', { scrap, balance: save.scrap }), countUp(scrap, isRecord && record ? record.score / result.score : null)))
    if (!isTutorial) lines.push(narrated(isRecord ? story.line('recordNew') : story.line('recordOld', { record: record.score })))
    if (firstTime) lines.push(...story.scene(id, 'after'))
    const title = story.titleOf(save.xp)
    if (title.rank !== titleBefore.rank || title.stage !== titleBefore.stage) {
      lines.push(narrated(story.line(title.stage === 0 ? 'rankUp' : 'stageUp', { rank: title.text })))
    }
    unlocked.forEach((level, index) => lines.push(narrated(story.level(level.id).unlocked, index === 0 ? { sounds: [{ name: 'unlock', delay: 0 }], ms: scrapRules.unlockMs } : null)))
    const allDone = allLevels(content.mechanics).every((level) => save.progress.done[level.id])
    if (firstTime && allDone) lines.push(narrated(story.line('toBeContinued')))
    lines.push(narrated(story.line('nextPrompt', story.level(nextId))))

    mode = 'outro'
    outro = { lines, index: 0, nextId }
    speakOutro()
  }

  // Schrott misst die Leistung, nicht die Länge: der Wert des Levels mal dem Anteil am fehlerfreien Durchgang.
  // So bringen lange Wörter und Sätze später nicht ein Vielfaches, und eine Blitzrunde nicht mehr als eine Mission.
  function scrapOf(level, result) {
    const share = Math.min(scrapRules.maxShare, result.ratio)
    return Math.round((level.scrap * share) / scrapRules.roundTo) * scrapRules.roundTo
  }

  // Der Schrott wird hörbar eingesammelt: Münzklimpern, das dichter wird und mit der Menge länger dauert.
  // beatenAt: Anteil des Einsammelns, an dem der alte Rekord fällt und ein Akzent erklingt
  function countUp(amount, beatenAt) {
    const seconds = Math.min(scrapRules.maxSeconds, Math.max(scrapRules.minSeconds, amount / scrapRules.kiloPerSecond))
    const sounds = []
    for (let at = 0, gap = scrapRules.firstGapSeconds; at < seconds; at += gap, gap = Math.max(scrapRules.lastGapSeconds, gap * scrapRules.gapFactor)) {
      sounds.push({ name: 'scrapTick', delay: at })
    }
    if (beatenAt) sounds.push({ name: 'scrapMark', delay: seconds * beatenAt })
    sounds.push({ name: 'scrapDone', delay: seconds })
    return { sounds, ms: seconds * 1000 + scrapRules.afterCountMs }
  }

  // Zeilen mit Vorlauf spielen erst ihre Geräusche, der Satz folgt danach oder beim nächsten Tastendruck
  function speakOutro() {
    const line = outro.lines[outro.index]
    if (line.lead && !line.leadPlayed) {
      line.leadPlayed = true
      for (const sound of line.lead.sounds) audio.sfx(sound.name, null, sound.delay)
      outroQuietSince = null
      outroLeadUntil = now() + line.lead.ms
      return
    }
    outroLeadUntil = null
    lastSaid = line
    const spoken = outro
    outroQuietSince = null
    speak(lastSaid).then((reason) => {
      if (reason === 'end' && outro === spoken && mode === 'outro') skipOutroLine()
    })
  }

  function skipOutroLine() {
    if (outroLeadUntil !== null) {
      audio.silence()
      return speakOutro()
    }
    if (outro.index >= outro.lines.length - 1) {
      outroQuietSince = now()
      return
    }
    outro.index += 1
    speakOutro()
  }

  // Bleibt es nach dem Abspann still, kommt der Hinweis auf Enter noch einmal
  function tick() {
    if (mode === 'run') apply(run.tick(gameNow()))
    else if (mode === 'outro' && outroLeadUntil !== null) { if (now() >= outroLeadUntil) speakOutro() }
    else if (mode === 'outro' && outroQuietSince !== null && now() - outroQuietSince >= OUTRO_REPEAT_MS) speakOutro()
  }

  function statusText() {
    const snapshot = run.snapshot()
    return story.line(snapshot.charged ? 'statusCharged' : 'status', {
      place: levelText().place,
      rank: story.rank(save.xp),
      combo: snapshot.multiplier,
      shield: snapshot.shield,
      score: snapshot.score,
      record: save.records[plan.level.id]?.score ?? 0,
    })
  }

  function notice(slot) {
    if (now() - lastNoticeAt < NOTICE_PAUSE_MS) return
    lastNoticeAt = now()
    audio.sfx('dry')
    interject({ text: story.line(slot), voice: null })
  }

  function keyDown(input) {
    if (mode !== 'run' && mode !== 'outro') return
    if (input.kind === 'silence') {
      voice.cancel()
      if (mode === 'run' && pendingSay) {
        const { id } = pendingSay
        pendingSay = null
        apply(run.spoken(id, gameNow()))
      }
    } else if (input.kind === 'control') {
      if (input.action === 'pause') onPauseRequest()
      else interject(input.action === 'status' ? { text: statusText(), voice: null } : lastSaid)
    } else if (input.kind === 'numpad' || input.kind === 'foreign') notice(input.kind)
    else if (mode === 'outro') {
      if (input.code === 'Enter') start(outro.nextId)
      else skipOutroLine()
    } else {
      // Ansagen, die zum Mittippen gedacht sind, schneidet ein Tastendruck nicht ab
      if (!speechStays) voice.cancel()
      pendingSay = null
      apply(run.key(input, gameNow()))
    }
  }

  function pause() {
    if (mode !== 'run' && mode !== 'outro') return
    modeBeforePause = mode
    mode = 'paused'
    pausedAt = now()
    voice.cancel()
    audio.suspend()
    run.releaseKeys()
    changed()
  }

  function leavePause() {
    if (mode !== 'paused') return
    mode = modeBeforePause
    pausedTotalMs += now() - pausedAt
    audio.resume()
  }

  function resume() {
    if (mode !== 'paused') return
    leavePause()
    if (mode === 'outro') speakOutro()
    else if (pendingSay) speakPending()
    else apply(run.prompt(gameNow()))
    changed()
  }

  function restart() {
    leavePause()
    start(plan.level.id)
  }

  function stop() {
    if (mode === 'idle') return
    leavePause()
    if (mode === 'run') {
      countPlaytime()
      persist()
    }
    voice.cancel()
    audio.stopAmbience()
    mode = 'idle'
  }

  return {
    start,
    keyDown,
    keyUp: (code) => run?.keyUp(code),
    tick,
    pause,
    resume,
    stop,
    restart,
    statusText,
    mode: () => mode,
    isFinished: () => (mode === 'paused' ? modeBeforePause : mode) === 'outro',
  }
}
