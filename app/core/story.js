// Löst Text-Platzhalter der Spiellogik in Sätze aus den Story-Daten auf.

const fill = (template, vars) => template.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '')

export function createStory(texts, layout) {
  // Allein stehend klein, sonst sagen manche Stimmen «Großbuchstabe»; im Satz groß,
  // sonst lesen sie «f.» als Abkürzung
  const letter = (char) => texts.letters[char] ?? char
  const letterInSentence = (char) => texts.letters[char] ?? char.toUpperCase()

  function path(char) {
    const { finger, rows, inward, isAnchor } = layout.pathTo(char)
    const moves = []
    if (rows) moves.push(texts.path.rows[rows])
    if (inward > 0) moves.push(texts.path.inward[inward])
    if (inward < 0) moves.push(texts.path.outward[-inward])
    if (!moves.length) moves.push(isAnchor ? texts.path.anchor : texts.path.rest)
    return `${texts.path.fingers[finger]}, ${moves.join(', ')}`
  }

  function direction(fromChar, toChar) {
    const { otherHand, rows, columns } = layout.direction(fromChar, toChar)
    if (otherHand) return texts.direction.otherHand
    const parts = []
    if (rows) parts.push(rows > 0 ? texts.direction.up : texts.direction.down)
    if (columns) {
      const side = columns < 0 ? texts.direction.left : texts.direction.right
      const count = Math.abs(columns)
      parts.push(side[count] ?? fill(side.many, { n: count }))
    }
    return parts.join(' ')
  }

  const capitalize = (text) => `${text[0].toUpperCase()}${text.slice(1)}`
  const titleText = (rank, stage) => [texts.rankStages[stage], texts.ranks[rank].name].filter(Boolean).join(' ')

  const oneOf = (list, pick) => list[Math.min(list.length - 1, Math.floor(pick * list.length))]

  // Szenenzeilen sind Text oder { voice, mood, text }: voice für eine andere Figur, mood für die Stimmung der Aufnahme
  function sceneLine(level, part, index) {
    const entry = texts.levels[level][part][index]
    return typeof entry === 'string' ? { text: entry, voice: null } : { voice: null, ...entry }
  }

  function speaker(slot, vars = {}) {
    if (vars.level && texts.levels[vars.level][slot]) return sceneLine(vars.level, slot, vars.index).voice
    return Object.keys(texts.spokenBy).find((name) => texts.spokenBy[name].includes(slot)) ?? null
  }

  const special = {
    word: ({ text, spell }) => (spell ? [...text].map(letter).join(', ') : text),
    letter: ({ char }) => letter(char),
    before: ({ level, index }) => sceneLine(level, 'before', index).text,
    finale: ({ level, index }) => sceneLine(level, 'finale', index).text,
    after: ({ level, index }) => sceneLine(level, 'after', index).text,
    chatter: ({ pick }) => oneOf(texts.lines.chatter, pick),
    tauntImpact: ({ pick }) => oneOf(texts.lines.tauntImpact, pick),
    hintDirection: ({ from, to }) => direction(from, to),
    exploreReveal: ({ char }) => fill(texts.lines.exploreReveal, { letter: letterInSentence(char) }),
    resumeAt: ({ char }) => fill(texts.lines.resumeAt, { letter: letterInSentence(char) }),
    hintLetter: ({ char }) => fill(texts.lines.hintLetter, { letter: letterInSentence(char), path: path(char) }),
    teach: ({ char, presses }) =>
      fill(texts.teach[char] ?? texts.teach.default, { letter: letterInSentence(char), path: path(char), times: texts.times[presses] }),
  }

  // Jeder Rang hat gleich breite Stufen mit Beiwort: «gefürchteter Funker». Stufe 0 ist der blosse Rang.
  function titleOf(xp) {
    const rank = texts.ranks.findLastIndex((entry) => xp >= entry.xp)
    const start = texts.ranks[rank].xp
    const end = texts.ranks[rank + 1]?.xp ?? texts.rankEnd
    const stage = Math.min(texts.rankStages.length - 1, Math.floor(((xp - start) / (end - start)) * texts.rankStages.length))
    return { rank, stage, text: titleText(rank, stage) }
  }

  return {
    title: texts.title,
    line: (slot, vars = {}) => (special[slot] ? special[slot](vars) : fill(texts.lines[slot], vars)),
    level: (id) => texts.levels[id],
    scene: (level, part) => texts.levels[level][part].map((_, index) => sceneLine(level, part, index)),
    speaker,
    voiceOf: (name) => (name ? { name, ...texts.voices[name] } : null),
    rank: (xp) => capitalize(titleOf(xp).text),
    titleOf,
    titleText,
    path,
    direction,
  }
}
