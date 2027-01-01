// Baut aus Lehrplan, Mechanik und Spielstand den Ablauf eines Runs und kennt die Freischaltungen.

import { isIntroduced, isSettled, keyWeakness, unsettledKeys } from './learner.js'

export function allLevels(mechanics) {
  return mechanics.stages.flatMap((stage) => stage.levels.map((level) => ({ ...level, stage: stage.id, world: stage.world })))
}

export const findLevel = (mechanics, id) => allLevels(mechanics).find((level) => level.id === id)

// Level mit Lehrplan; Mission 0 zeigt nur die Finger und hat keinen
const lessons = (mechanics) => allLevels(mechanics).filter((level) => level.curriculum)

const keysOf = (curriculum, id) => curriculum.levels[id].keyGroups.flat()

// Tasten aller früheren Lehrplan-Abschnitte, ohne die des Levels selbst
export function keysBefore({ curriculum, mechanics }, levelId) {
  const level = findLevel(mechanics, levelId)
  const earlier = []
  for (const other of lessons(mechanics)) {
    if (other.curriculum === level.curriculum) break
    if (!earlier.includes(other.curriculum)) earlier.push(other.curriculum)
  }
  return earlier.flatMap((id) => keysOf(curriculum, id))
}

export const keysUpTo = (content, levelId) => [
  ...keysBefore(content, levelId),
  ...keysOf(content.curriculum, findLevel(content.mechanics, levelId).curriculum),
]

export const isTypeable = (text, chars) => [...text].every((char) => chars.includes(char))

// Lehrplan-Abschnitte bis einschließlich des Levels, jeder nur einmal
export function curriculaUpTo(mechanics, levelId) {
  const ids = []
  for (const level of lessons(mechanics)) {
    if (!ids.includes(level.curriculum)) ids.push(level.curriculum)
    if (level.id === levelId) break
  }
  return ids
}

// Wörter aller bisherigen Abschnitte: spätere Levels mischen Altes mit Neuem
const wordsSoFar = (content, level, chars) =>
  curriculaUpTo(content.mechanics, level.id).flatMap((id) => wordPool(content.curriculum, id, chars))

// Jeder n-te Gegner einer Welle ist ein schneller Jäger
const withHunters = (spawns, every) => (every ? spawns.map((spawn, index) => ((index + 1) % every ? spawn : { ...spawn, fast: true })) : spawns)

export function wordPool(curriculum, curriculumId, chars) {
  const { words, bursts = [] } = curriculum.levels[curriculumId]
  return [
    ...words.map((text) => ({ text, spell: false })),
    ...bursts.map((text) => ({ text, spell: true })),
  ].filter((item) => isTypeable(item.text, chars))
}

// Was ein Level noch sperrt: die fehlende Mission, die noch unsicheren Tasten, oder null, wenn es offen ist
export function lockOf(content, save, level) {
  if (level.requires && !save.progress.done[level.requires]) return { requires: level.requires }
  // settled: Diese Blitzrunde wartet zusätzlich, bis jede ihrer Tasten sicher sitzt
  if (!level.settled) return null
  const keys = unsettledKeys(save.learner, keysUpTo(content, level.id))
  return keys.length ? { keys, practice: level.requires } : null
}

export const availableLevels = (content, save) => allLevels(content.mechanics).filter((level) => !lockOf(content, save, level))

export function recommendedLevel(content, save) {
  const open = availableLevels(content, save)
  return (open.find((level) => !save.progress.done[level.id]) ?? open.at(-1)).id
}

const say = (slot, vars = {}) => ({ kind: 'say', slot, vars })
const repeat = (count, spawn) => Array.from({ length: count }, () => spawn)
const scene = (texts, levelId, part) => texts.levels[levelId][part].map((_, index) => say(part, { level: levelId, index }))

function firstRunSteps(content, level, save, sayOnce) {
  const { curriculum } = content
  const { firstRun } = level
  const known = keysBefore(content, level.id)
  const steps = []

  curriculum.levels[level.curriculum].keyGroups.forEach((group, groupIndex) => {
    const fresh = group.filter((char) => !isIntroduced(save.learner, char))
    known.push(...group)
    if (!fresh.length) return
    const maxActive = groupIndex + 1 >= firstRun.doubleFromGroup ? 2 : 1
    const pool = wordPool(curriculum, level.curriculum, known).filter((item) => group.some((char) => item.text.includes(char)))

    steps.push({ kind: 'wave', spawns: fresh.map((char) => ({ type: 'teach', char, presses: firstRun.pressesPerNewKey })) })
    steps.push(...sayOnce('dronesIntro'))
    steps.push({ kind: 'wave', maxActive, spawns: repeat(firstRun.dronesPerGroup, { type: 'drone', keys: [...known] }) })
    if (!pool.length) return
    steps.push(...sayOnce('wordsIntro'))
    steps.push({ kind: 'wave', maxActive, spawns: repeat(firstRun.wordsPerGroup, { type: 'word', pool, prefer: group }) })
    steps.push({ kind: 'reload' })
  })
  const mixed = wordsSoFar(content, level, known)
  for (const count of firstRun.mixedWaves ?? []) {
    steps.push({ kind: 'wave', maxActive: 2, spawns: withHunters(repeat(count, { type: 'word', pool: mixed, prefer: [] }), level.fastEvery) })
    steps.push({ kind: 'reload' })
  }
  return steps
}

function replaySteps(content, level) {
  const { replay } = level
  const keys = keysUpTo(content, level.id)
  const pool = wordsSoFar(content, level, keys)
  const steps = [{ kind: 'wave', chatter: true, maxActive: replay.maxActive, spawns: repeat(replay.drones, { type: 'drone', keys }) }]
  for (const count of replay.waves) {
    steps.push({ kind: 'wave', maxActive: replay.maxActive, spawns: withHunters(repeat(count, { type: 'word', pool, prefer: [] }), level.fastEvery) })
    steps.push({ kind: 'reload' })
  }
  return steps
}

// Schlusskampf: Wörter und Sonden gemischt, schneller als der Rest
function finaleSteps(content, level, save) {
  const { finale } = level
  const keys = keysUpTo(content, level.id)
  const pool = wordsSoFar(content, level, keys)
  const spawns = []
  for (let i = 0; i < Math.max(finale.words, finale.drones); i++) {
    if (i < finale.drones) spawns.push({ type: 'drone', keys })
    if (i < finale.words) spawns.push({ type: 'word', pool, prefer: [] })
  }
  const intro = save.progress.done[level.id] ? [say('finaleAgain')] : scene(content.texts, level.id, 'finale')
  return [...intro, { kind: 'wave', finale: true, maxActive: finale.maxActive, speed: finale.speed, spawns: withHunters(spawns, level.fastEvery) }]
}

const grip = (slot, hint = slot) => ({ kind: 'reload', slot, hint })

// Mission 0: jeder Finger mit seinen Tasten, nach jedem Ausflug der Griff auf die Kerben, am Ende die Musterung
function tutorialSteps(level) {
  const steps = [{ ...grip('crewGrip', 'crewGripHint'), explain: true }, say('crewStance')]
  level.crew.forEach(({ finger, keys: [home, ...others] }, index) => {
    steps.push(say('crewIntro', { finger }), { kind: 'press', char: home })
    steps.push(...others.map((char) => ({ kind: 'press', char, slot: 'crewKey', back: true })))
    if (index + 1 === level.halfAfter) steps.push(say('crewHalf'))
  })
  steps.push(say('musterIntro'), ...level.muster.map((char) => ({ kind: 'press', char, slot: 'muster', toneless: true })))
  return steps
}

// Appell vor einer bekannten Mission: der Griff, dann die unsichersten Tasten mit ihrem Finger.
// Sitzen alle Tasten, bleibt nur der Griff.
function rollCallSteps(content, level, save) {
  const keys = keysOf(content.curriculum, level.curriculum)
  const intro = save.flags['said:rollCallFirst'] ? [] : [{ ...say('rollCallFirst'), once: true }]
  if (level.type === 'blitz' || isSettled(save.learner, keys)) return [grip('rollCall')]
  const weakest = [...keys].sort((a, b) => keyWeakness(save.learner, b) - keyWeakness(save.learner, a)).slice(0, content.mechanics.rollCall.maxKeys)
  const called = keys.filter((char) => weakest.includes(char))
  return [...intro, grip('rollCall'), ...called.map((char) => ({ kind: 'press', char, slot: 'rollKey' })), say('rollCallDone')]
}

function missionSteps(content, level, save) {
  const explained = []
  const sayOnce = (slot) => {
    if (save.flags[`said:${slot}`] || explained.includes(slot)) return []
    explained.push(slot)
    return [{ ...say(slot), once: true }]
  }
  const isFirstRun = keysOf(content.curriculum, level.curriculum).some((char) => !isIntroduced(save.learner, char))
  // Tasten früherer Missionen, die erst später dazukamen, holt die Mission als Erstes nach
  const missed = keysBefore(content, level.id).filter((char) => !isIntroduced(save.learner, char))
  const catchUp = missed.length ? [{ kind: 'wave', spawns: missed.map((char) => ({ type: 'teach', char, presses: level.firstRun.pressesPerNewKey })) }] : []
  const steps = isFirstRun ? firstRunSteps(content, level, save, sayOnce) : [...rollCallSteps(content, level, save), ...replaySteps(content, level)]
  if (steps.at(-1).kind !== 'reload') steps.push({ kind: 'reload' })
  return [...catchUp, ...steps, ...finaleSteps(content, level, save)]
}

export function planRun(content, levelId, save) {
  const level = findLevel(content.mechanics, levelId)
  const isNew = !save.progress.done[level.id]
  const steps = []
  if (!save.flags.checked) steps.push(say('checkIntro'), { kind: 'sideTest' }, { kind: 'echoTest' })
  if (isNew) steps.push(...scene(content.texts, level.id, 'before'))

  if (level.type === 'tutorial') steps.push(...tutorialSteps(level))
  else if (level.type === 'blitz') steps.push(...rollCallSteps(content, level, save), { kind: 'blitz', keys: keysUpTo(content, level.id), seconds: level.seconds })
  else steps.push(...missionSteps(content, level, save))

  const firstReload = steps.find((step) => step.kind === 'reload' && !step.slot)
  if (firstReload && !save.flags.reloadTaught) firstReload.explain = true
  steps.push({ kind: 'end' })
  const said = Object.keys(save.flags).filter((name) => name.startsWith('said:')).map((name) => name.slice(5))
  return { level, steps, said, taunts: !isNew }
}
