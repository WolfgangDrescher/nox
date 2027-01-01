// Löst Text-Platzhalter der Spiellogik in Sätze aus den Story-Daten auf.

const fill = (template, vars) => template.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '')

export function createStory(texts, layout) {
  // Allein stehend klein, sonst sagen manche Stimmen «Großbuchstabe»; im Satz groß,
  // sonst lesen sie «f.» als Abkürzung
  const letter = (char) => texts.letters[char] ?? char
  const letterInSentence = (char) => texts.letters[char] ?? char.toUpperCase()

  // Finger, Weg und Taste sind eigene Sätze: So reichen wenige Aufnahmen für die ganze Tastatur
  const fingerOf = (char) => texts.path.fingers[layout.pathTo(char).finger]
  const keyName = (char) => `${letterInSentence(char)}.`

  function moves(char) {
    const { rows, columns } = layout.pathTo(char)
    const parts = []
    if (rows) parts.push(texts.path.rows[rows])
    if (columns) parts.push((columns > 0 ? texts.path.right : texts.path.left)[Math.abs(columns)])
    return parts
  }

  const path = (char) => [fingerOf(char), ...moves(char)].join(' ')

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
    hintLetter: ({ char }) => `${path(char)} ${keyName(char)}`,
    exploreKey: ({ char }) => `${keyName(char)} ${fingerOf(char)}`,
    rollKey: ({ char }) => `${fingerOf(char)} ${keyName(char)}`,
    crewKey: ({ char }) => [...moves(char), keyName(char)].join(' '),
    muster: ({ char }) => path(char),
    crewIntro: ({ finger }) => texts.crew[finger],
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
    fingerOf,
    direction,
  }
}
