// Lernmodell: Trefferquote und Reaktionszeit pro Taste, Dauer pro Übergang, daraus die Auswahl.

const SMOOTHING = 0.15
const SETTLED_SAMPLES = 12
const SETTLED_ACCURACY = 0.8
const SURE_SAMPLES = 20
const SURE_ACCURACY = 0.88

export function createLearnerState() {
  return { keys: {}, pairs: {}, difficulty: 1, blitzWindowMs: null }
}

function keyStats(state, char) {
  return (state.keys[char] ??= { samples: 0, accuracy: 0.5, reactionMs: null, introduced: false })
}

export function markIntroduced(state, char) {
  keyStats(state, char).introduced = true
}

export function isIntroduced(state, char) {
  return Boolean(state.keys[char]?.introduced)
}

export function recordKey(state, char, { correct, reactionMs = null }) {
  const stats = keyStats(state, char)
  stats.samples += 1
  stats.accuracy += SMOOTHING * ((correct ? 1 : 0) - stats.accuracy)
  if (correct && reactionMs !== null) {
    stats.reactionMs = stats.reactionMs === null ? reactionMs : stats.reactionMs + SMOOTHING * (reactionMs - stats.reactionMs)
  }
}

export function recordPair(state, fromChar, toChar, intervalMs) {
  const pair = (state.pairs[fromChar + toChar] ??= { samples: 0, intervalMs })
  pair.samples += 1
  pair.intervalMs += SMOOTHING * (intervalMs - pair.intervalMs)
}

const clamp01 = (value) => Math.max(0, Math.min(1, value))

export function keyWeakness(state, char) {
  const stats = state.keys[char]
  if (!stats) return 1
  const slowness = stats.reactionMs === null ? 0.5 : clamp01((stats.reactionMs - 400) / 1600)
  const novelty = 1 / (1 + stats.samples / 5)
  return 0.6 * (1 - stats.accuracy) + 0.25 * slowness + 0.15 * novelty
}

function pairWeakness(state, fromChar, toChar) {
  const pair = state.pairs[fromChar + toChar]
  return pair ? clamp01((pair.intervalMs - 300) / 1500) : 0.5
}

export function wordWeight(state, text) {
  const chars = [...text]
  const weaknesses = chars.map((char) => keyWeakness(state, char))
  const mean = weaknesses.reduce((sum, value) => sum + value, 0) / chars.length
  let pairs = 0
  for (let i = 1; i < chars.length; i++) pairs += pairWeakness(state, chars[i - 1], chars[i])
  const pairMean = chars.length > 1 ? pairs / (chars.length - 1) : 0
  return 0.15 + mean + 0.5 * Math.max(...weaknesses) + 0.3 * pairMean
}

function pickWeighted(items, weightOf, rng) {
  const weights = items.map(weightOf)
  let threshold = rng() * weights.reduce((sum, weight) => sum + weight, 0)
  for (let i = 0; i < items.length; i++) {
    threshold -= weights[i]
    if (threshold <= 0) return items[i]
  }
  return items[items.length - 1]
}

// items: [{ text, spell }], avoid: zuletzt gespielte Texte, prefer: Tasten, die vorkommen sollen
export function pickWord(state, items, { rng, avoid = [], prefer = [] }) {
  const fresh = items.filter((item) => !avoid.includes(item.text))
  const candidates = fresh.length ? fresh : items
  return pickWeighted(candidates, (item) => {
    const preferred = prefer.some((char) => item.text.includes(char)) ? 3 : 1
    const burst = item.spell && preferred === 1 ? 0.4 : 1
    return wordWeight(state, item.text) ** 2 * preferred * burst
  }, rng)
}

export function pickKey(state, chars, { rng, avoid = null }) {
  const candidates = chars.length > 1 ? chars.filter((char) => char !== avoid) : chars
  return pickWeighted(candidates, (char) => 0.2 + keyWeakness(state, char) ** 2, rng)
}

function reaches(state, chars, samples, accuracy) {
  return chars.every((char) => state.keys[char]?.samples >= samples && state.keys[char].accuracy >= accuracy)
}

export const isSettled = (state, chars) => reaches(state, chars, SETTLED_SAMPLES, SETTLED_ACCURACY)
export const unsettledKeys = (state, chars) => chars.filter((char) => !isSettled(state, [char]))
export const isSure = (state, char) => reaches(state, [char], SURE_SAMPLES, SURE_ACCURACY)

export function weakestKeys(state, count) {
  return Object.keys(state.keys)
    .filter((char) => state.keys[char].samples > 0)
    .sort((a, b) => keyWeakness(state, b) - keyWeakness(state, a))
    .slice(0, count)
}

// Hält den Spieler bei knappen Siegen: lockere Runs ziehen an, Einbrüche geben nach.
export function adjustDifficulty(state, { collapses, shieldLeft }) {
  if (collapses > 0) state.difficulty *= 0.82
  else if (shieldLeft > 0.5) state.difficulty *= 1.12
  state.difficulty = Math.max(0.5, Math.min(2, state.difficulty))
}
