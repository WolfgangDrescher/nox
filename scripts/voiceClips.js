// Vergleicht die festen Texte des Spiels mit den vorhandenen Sprachclips.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NARRATOR, hashText, listClips } from '../app/core/clips.js'

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const readJson = (path) => JSON.parse(readFileSync(fromRoot(path), 'utf8'))

export const CLIP_DIR = fromRoot('public/voice')
export const MANIFEST_FILE = fromRoot('app/data/voice.json')
export const clipFile = (key) => `${CLIP_DIR}/${key}.mp3`
export const readConfig = () => readJson('scripts/voice.config.json')

// source ändert sich, sobald Stimme, Modell oder Einstellungen wechseln: dann ist der Clip veraltet
export function wantedClips(config = readConfig()) {
  const content = {
    texts: readJson('app/data/story.json'),
    curriculum: readJson('app/data/curriculum.json'),
    mechanics: readJson('app/data/mechanics.json'),
    layout: readJson('app/data/layout.json'),
  }
  // say: was der Sprachdienst liest, falls er den Text selbst schlecht ausspricht
  const sayPart = (part) => config.say[part] ?? part
  // Ziffern liest der Dienst sonst englisch
  // Übungswörter stehen klein in den Daten; gross und mit Punkt liest der Dienst sie als deutsches Wort
  const sayWord = (text) => (/^[a-zäöüß]{2,}$/.test(text) ? `${text[0].toUpperCase()}${text.slice(1)}.` : text)
  const sayNumbers = (text) => text.replace(/\d+/g, (number) => config.say[number] ?? number)
  return listClips(content).map((clip) => {
    const say = config.say[clip.text] ?? sayWord(sayNumbers(clip.text.split(', ').map(sayPart).join(', ')))
    // Wörter und Buchstaben bekommen einen stillen Vorspann, damit der Dienst sie deutsch liest
    const context = /[.!?]$/.test(clip.text) ? null : config.context
    const voice = [config.provider, config.model, config.format, config.language, config.voices[clip.speaker]]
    return { ...clip, say, context, source: hashText(JSON.stringify(context ? [voice, say, context] : [voice, say])) }
  })
}

export function clipStatus(config = readConfig()) {
  const rendered = readJson('app/data/voice.json').clips
  const wanted = wantedClips(config)
  const isCurrent = (clip) => rendered[clip.key] === clip.source && existsSync(clipFile(clip.key))
  const wantedKeys = new Set(wanted.map((clip) => clip.key))
  const files = existsSync(CLIP_DIR) ? readdirSync(CLIP_DIR).filter((name) => name.endsWith('.mp3')) : []
  return {
    wanted,
    current: wanted.filter(isCurrent),
    open: wanted.filter((clip) => !isCurrent(clip)),
    orphans: files.map((name) => name.slice(0, -4)).filter((key) => !wantedKeys.has(key)),
  }
}

const PREVIEW_LINES_PER_SPEAKER = 2

// Kleine Auswahl zum Probehören: je Figur zwei kurze Sätze, dazu die Wörter und Buchstaben aus der Konfiguration
export function previewClips(wanted, config = readConfig()) {
  const isSentence = (clip) => /[.!?]$/.test(clip.text)
  const shortest = (speaker) =>
    wanted.filter((clip) => clip.speaker === speaker && isSentence(clip))
      .sort((a, b) => a.text.length - b.text.length)
      .slice(0, PREVIEW_LINES_PER_SPEAKER)
  const named = wanted.filter((clip) => clip.speaker === NARRATOR && config.preview.includes(clip.text))
  return [...Object.keys(config.voices).flatMap(shortest), ...named]
}

export function statusMessage({ wanted, open, current }) {
  if (!open.length) return null
  if (!current.length) return `Sprachclips: noch keine gebaut (${wanted.length} Texte). Das Spiel nutzt die Browser-Stimme. Bauen mit: npm run voice`
  return `Sprachclips: ${open.length} von ${wanted.length} fehlen oder sind veraltet, dort spricht die Browser-Stimme. Bauen mit: npm run voice`
}
