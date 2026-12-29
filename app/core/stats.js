// Statistik: zählt abgeschlossene Durchgänge und fasst den Spielstand für die Statistikseite zusammen.

const HISTORY_LENGTH = 100
const DAYS_SHOWN = 14
const MIN_PAIR_SAMPLES = 3

export function createStats() {
  return { runs: 0, hits: 0, errors: 0, targets: 0, cleanTargets: 0, collapses: 0, bestMultiplier: 1 }
}

const ratio = (part, whole) => (whole > 0 ? part / whole : null)

export function recordRun(save, levelId, result, date) {
  const stats = save.stats
  stats.runs += 1
  for (const field of ['hits', 'errors', 'targets', 'cleanTargets', 'collapses']) stats[field] += result[field]
  stats.bestMultiplier = Math.max(stats.bestMultiplier, result.bestMultiplier)
  save.history.push({
    date,
    level: levelId,
    score: result.score,
    grade: result.grade,
    accuracy: ratio(result.hits, result.hits + result.errors),
  })
  save.history.splice(0, save.history.length - HISTORY_LENGTH)
}

function shiftDate(date, days) {
  const shifted = new Date(`${date}T12:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

// Tage in Folge bis heute; heute darf noch fehlen
function streakOf(playtime, today) {
  let day = playtime[today] ? today : shiftDate(today, -1)
  let streak = 0
  for (; playtime[day]; day = shiftDate(day, -1)) streak += 1
  return streak
}

// levels: [{ id, name }], chars: alle Tasten der Tastatur
export function summarize(save, { levels, chars, today }) {
  const { stats, learner, playtime, history } = save
  const keys = chars
    .filter((char) => learner.keys[char]?.samples)
    .map((char) => ({ char, ...learner.keys[char] }))
  const pairs = Object.entries(learner.pairs).map(([pair, value]) => ({ from: [...pair][0], to: [...pair][1], ...value }))
  const pairSamples = pairs.reduce((sum, pair) => sum + pair.samples, 0)
  const meanIntervalMs = ratio(pairs.reduce((sum, pair) => sum + pair.intervalMs * pair.samples, 0), pairSamples)
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) => {
    const date = shiftDate(today, index - DAYS_SHOWN + 1)
    return { date, seconds: playtime[date] ?? 0 }
  })
  const reactions = keys.filter((key) => key.reactionMs !== null)

  return {
    xp: save.xp,
    runs: stats.runs,
    playSeconds: Object.values(playtime).reduce((sum, seconds) => sum + seconds, 0),
    daysPlayed: Object.keys(playtime).length,
    streak: streakOf(playtime, today),
    hits: stats.hits,
    errors: stats.errors,
    accuracy: ratio(stats.hits, stats.hits + stats.errors),
    targets: stats.targets,
    cleanShare: ratio(stats.cleanTargets, stats.targets),
    collapses: stats.collapses,
    bestMultiplier: stats.bestMultiplier,
    strokesPerMinute: meanIntervalMs ? Math.round(60000 / meanIntervalMs) : null,
    meanReactionMs: ratio(reactions.reduce((sum, key) => sum + key.reactionMs, 0), reactions.length),
    keysKnown: keys.length,
    keys: [...keys].sort((a, b) => a.accuracy - b.accuracy),
    slowestPairs: pairs.filter((pair) => pair.samples >= MIN_PAIR_SAMPLES).sort((a, b) => b.intervalMs - a.intervalMs).slice(0, 5),
    fastestPairs: pairs.filter((pair) => pair.samples >= MIN_PAIR_SAMPLES).sort((a, b) => a.intervalMs - b.intervalMs).slice(0, 5),
    days,
    longestDaySeconds: Math.max(0, ...days.map((day) => day.seconds)),
    levels: levels.map((level) => ({
      ...level,
      done: Boolean(save.progress.done[level.id]),
      record: save.records[level.id] ?? null,
      runs: history.filter((run) => run.level === level.id).length,
    })),
    recentRuns: history.slice(-10).reverse().map((run) => ({ ...run, name: levels.find((level) => level.id === run.level)?.name ?? run.level })),
  }
}
