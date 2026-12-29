// Aufgenommene Sprachclips: welche festen Texte es gibt und unter welchem Schlüssel sie liegen.

export const NARRATOR = 'nox'

// cyrb53: kurzer, stabiler Hash, im Browser und in Node gleich
export function hashText(text) {
  let high = 0xdeadbeef
  let low = 0x41c6ce57
  for (const char of text) {
    const code = char.codePointAt(0)
    high = Math.imul(high ^ code, 2654435761)
    low = Math.imul(low ^ code, 1597334677)
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909)
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909)
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(16).padStart(14, '0')
}

export const clipKey = (speaker, text) => `${speaker ?? NARRATOR}-${hashText(text)}`

const isFixed = (text) => !text.includes('{')

// Alle Texte, die immer gleich lauten: [{ key, speaker, text }]
export function listClips({ texts, curriculum, layout }) {
  const clips = new Map()
  const add = (speaker, text) => {
    if (isFixed(text)) clips.set(clipKey(speaker, text), { key: clipKey(speaker, text), speaker, text })
  }
  const speakerOfSlot = (slot) =>
    Object.keys(texts.spokenBy).find((name) => texts.spokenBy[name].includes(slot)) ?? NARRATOR

  add(NARRATOR, texts.voiceSample)
  for (const [slot, line] of Object.entries(texts.lines)) {
    for (const text of [line].flat()) add(speakerOfSlot(slot), text)
  }
  for (const level of Object.values(texts.levels)) {
    for (const part of ['before', 'finale', 'after']) {
      for (const entry of level[part] ?? []) {
        if (typeof entry === 'string') add(NARRATOR, entry)
        else add(entry.by ?? NARRATOR, entry.text)
      }
    }
  }
  const letter = (char) => texts.letters[char] ?? char
  for (const row of layout.rows) {
    for (const [, char] of row.keys) add(NARRATOR, letter(char))
  }
  for (const level of Object.values(curriculum.levels)) {
    for (const word of level.words) add(NARRATOR, word)
    for (const burst of level.bursts) add(NARRATOR, [...burst].map(letter).join(', '))
  }
  return [...clips.values()]
}
