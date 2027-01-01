// Aufgenommene Sprachclips: welche Texte im Spiel vorkommen und unter welchem Schlüssel sie liegen.

import { createLayout } from './layout.js'
import { createStory } from './story.js'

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

const NAME_LENGTH = 40
const HASH_LENGTH = 8
const PLAIN = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

// Anfang des Textes als lesbarer Dateiname: klein, ohne Umlaute, mit Bindestrichen
function readableName(text) {
  const plain = text.toLowerCase().replace(/[äöüß]/g, (char) => PLAIN[char]).replace(/[^a-z0-9]+/g, '-')
  return plain.slice(0, NAME_LENGTH).replace(/^-+|-+$/g, '')
}

// Lesbarer Anfang plus Hash, weil lange Texte gleich beginnen können
export function clipKey(speaker, text) {
  const parts = [speaker ?? NARRATOR, readableName(text), hashText(text).slice(-HASH_LENGTH)]
  return parts.filter(Boolean).join('-')
}

// Sätze, die sich aus wenigen Teilen kombinieren, liegen als ein Clip je Teil vor
export const splitSentences = (text) => text.match(/[^.!?]+[.!?]+/g)?.map((sentence) => sentence.trim()) ?? [text]

const isFixed = (text) => !text.includes('{')

// Ein Satz aus nur einem Buchstaben («R.») nutzt den Clip des Buchstabens
export function spokenForms(part) {
  const bare = part.replace(/\.$/, '')
  return [part, bare, bare.toLowerCase()]
}

// Alle Texte ohne Zahlen aus dem Spielverlauf: [{ key, speaker, text, mood }]; mood nur, wo die Daten eine nennen
export function listClips({ texts, curriculum, mechanics, layout: layoutData }) {
  const layout = createLayout(layoutData)
  const story = createStory(texts, layout)
  const clips = new Map()
  const add = (speaker, text, mood = null) => {
    if (isFixed(text)) clips.set(clipKey(speaker, text), { key: clipKey(speaker, text), speaker, text, mood })
  }
  const moodOfSlot = (slot) => Object.keys(texts.moods).find((name) => texts.moods[name].includes(slot)) ?? null
  const speakerOfSlot = (slot) =>
    Object.keys(texts.spokenBy).find((name) => texts.spokenBy[name].includes(slot)) ?? NARRATOR

  add(NARRATOR, texts.voiceSample)
  for (const [slot, line] of Object.entries(texts.lines)) {
    for (const text of [line].flat()) add(speakerOfSlot(slot), text, moodOfSlot(slot))
  }
  for (const level of Object.values(texts.levels)) {
    for (const part of ['before', 'finale', 'after']) {
      for (const entry of level[part] ?? []) {
        if (typeof entry === 'string') add(NARRATOR, entry)
        else add(entry.voice ?? NARRATOR, entry.text, entry.mood ?? null)
      }
    }
  }
  const letter = (char) => texts.letters[char] ?? char
  const allChars = layoutData.rows.flatMap((row) => row.keys.map(([, char]) => char))
  for (const char of allChars) add(NARRATOR, letter(char))
  const isLetterName = (sentence) => spokenForms(sentence).some((form) => allChars.map(letter).includes(form))
  // Bausteine der Wege: Finger, Reihen und Seiten, dazu die Vorstellung jedes Fingers
  for (const group of [texts.path.fingers, texts.path.rows, texts.path.right, texts.path.left, texts.crew]) {
    for (const text of Object.values(group)) add(NARRATOR, text)
  }

  // Zusammengesetzte Sätze, deren Varianten sich aufzählen lassen
  const gameLevels = mechanics.stages.flatMap((stage) => stage.levels)
  const pressCounts = new Set(gameLevels.map((level) => level.firstRun?.pressesPerNewKey).filter(Boolean))
  const taughtChars = Object.values(curriculum.levels).flatMap((level) => level.keyGroups.flat())
  for (const char of taughtChars) {
    for (const presses of pressCounts) {
      // Eigene Einführungen sind ein Clip, die allgemeine setzt sich aus Bausteinen zusammen
      if (texts.teach[char]) add(NARRATOR, story.line('teach', { char, presses }))
      else for (const sentence of splitSentences(story.line('teach', { char, presses }))) if (!isLetterName(sentence)) add(NARRATOR, sentence)
    }
    for (const slot of ['resumeAt', 'exploreReveal']) add(NARRATOR, story.line(slot, { char }))
    for (const from of allChars) {
      if (from === char) continue
      for (const sentence of splitSentences(story.line('hintDirection', { from, to: char }))) add(NARRATOR, sentence)
    }
  }
  // Den Startrang und von Anfang an offene Missionen sagt das Spiel nie an
  texts.ranks.forEach((rank, index) => {
    if (index > 0) add(NARRATOR, story.line('rankUp', { rank: rank.name }))
    for (let stage = 1; stage < texts.rankStages.length; stage++) add(NARRATOR, story.line('stageUp', { rank: story.titleText(index, stage) }))
  })
  for (const level of gameLevels) {
    const { name } = texts.levels[level.id]
    add(NARRATOR, story.line('nextPrompt', { name }))
    if (level.requires) add(NARRATOR, texts.levels[level.id].unlocked)
  }
  for (const level of Object.values(curriculum.levels)) {
    for (const word of level.words) add(NARRATOR, word)
    for (const burst of level.bursts) add(NARRATOR, [...burst].map(letter).join(', '))
  }
  return [...clips.values()]
}
