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
  return listClips(content).map((clip) => {
    const mood = moodOf(clip, config)
    const tagged = usesTags(config) && mood
    const say = `${tagged ? `${mood.tag} ` : ''}${spokenText(clip.text, config.say)}`
    const context = usesTags(config) ? null : contextOf(clip.text, config) ?? mood?.context ?? null
    const { id, settings } = config.voices[clip.speaker]
    const voice = [config.provider, config.model, config.format, config.language, { id, settings }]
    return { ...clip, say, context, mood: mood?.name ?? null, source: hashText(JSON.stringify(context ? [voice, say, context] : [voice, say])) }
  })
}

// eleven_v3 nimmt die Stimmung als Marke im Text, ältere Modelle lesen sie aus Vor- und Nachspann
const usesTags = (config) => config.model.includes('v3')

// Stimmung eines Satzes: die aus den Spieltexten, sonst die Vorgabe der Figur
function moodOf(clip, config) {
  if (!isSentence(clip.text)) return null
  const name = clip.mood ?? config.voices[clip.speaker].mood
  return config.moods[name] ? { name, ...config.moods[name] } : null
}

const isSentence = (text) => /[.!?]$/.test(text)
const isLetters = (text) => text.split(', ').every((part) => /^\p{L}$/u.test(part))

// Stiller Vorspann und Nachspann, damit der Dienst kurze Clips deutsch liest: [davor, danach]
function contextOf(text, config) {
  if (isSentence(text)) return null
  return isLetters(text) ? config.context.letter : config.context.word
}

// Was der Sprachdienst liest. names: Lesehilfen für Buchstaben und Ziffern
function spokenText(text, names) {
  const name = (char) => names[char.toLowerCase()] ?? char
  if (isLetters(text)) return `${text.split(', ').map(name).join(', ')}.`
  if (/^\d+$/.test(text)) return `${name(text)}.`
  // Für einen ganzen Text festgelegt
  if (text in names) return names[text]
  // Übungswörter stehen klein in den Daten; gross und mit Punkt liest der Dienst sie als deutsches Wort
  if (/^[\p{Ll}]{2,}$/u.test(text)) return `${text[0].toUpperCase()}${text.slice(1)}.`
  return text
    // Ziffern liest der Dienst sonst englisch
    .replace(/\d+/g, (number) => names[number] ?? number)
    // Ein einzelner Buchstabe im Satz wird als Name gelesen, danach folgt eine Pause: «Weiter mit Jott. Los.»
    .replace(/(?<!\p{L})(\p{Lu})(?!\p{L})(, (\p{L}))?/gu, (_, char, pause, next) => (pause ? `${name(char)}. ${next.toUpperCase()}` : name(char)))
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

// Auswahl zum Probehören: mit pick alle Clips mit diesem Textteil, sonst je Figur und Stimmung
// der längste Satz, dazu die Wörter und Buchstaben aus der Konfiguration
export function previewClips(wanted, config = readConfig(), pick = null) {
  if (pick) return wanted.filter((clip) => clip.text.includes(pick))
  const longest = new Map()
  for (const clip of wanted.filter((candidate) => candidate.mood)) {
    const group = `${clip.speaker} ${clip.mood}`
    if (clip.text.length > (longest.get(group)?.text.length ?? 0)) longest.set(group, clip)
  }
  const named = wanted.filter((clip) => clip.speaker === NARRATOR && config.preview.includes(clip.text))
  return [...longest.values(), ...named]
}

export function statusMessage({ wanted, open, current }) {
  if (!open.length) return null
  if (!current.length) return `Sprachclips: noch keine gebaut (${wanted.length} Texte). Das Spiel nutzt die Browser-Stimme. Bauen mit: npm run voice`
  return `Sprachclips: ${open.length} von ${wanted.length} fehlen oder sind veraltet, dort spricht die Browser-Stimme. Bauen mit: npm run voice`
}
