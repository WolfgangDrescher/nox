// Vergleicht die festen Texte des Spiels mit den vorhandenen Sprachclips.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NARRATOR } from '../app/core/clips.js'
import { clipRequests } from '../app/core/clipRequest.js'

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const readJson = (path) => JSON.parse(readFileSync(fromRoot(path), 'utf8'))

export const CLIP_DIR = fromRoot('public/voice')
export const MANIFEST_FILE = fromRoot('app/data/voice.json')
export const DATES_FILE = fromRoot('app/data/voiceDates.json')
export const clipFile = (key) => `${CLIP_DIR}/${key}.mp3`
export const readConfig = () => readJson('scripts/voice.config.json')

export function wantedClips(config = readConfig()) {
  return clipRequests({
    texts: readJson('app/data/story.json'),
    curriculum: readJson('app/data/curriculum.json'),
    mechanics: readJson('app/data/mechanics.json'),
    layout: readJson('app/data/layout.json'),
  }, config)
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

export const readDates = () => (existsSync(DATES_FILE) ? JSON.parse(readFileSync(DATES_FILE, 'utf8')).clips : {})

// Zeitpunkt eines Baulaufs in Ortszeit auf die Minute; alle Clips eines Laufs tragen denselben
export function buildTime(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

// Erster und letzter Commit der Datei; null ohne Git oder für eine noch nie eingecheckte Datei
export function gitDates(key) {
  try {
    const args = ['log', '--date=format-local:%Y-%m-%dT%H:%M', '--format=%ad', '--', clipFile(key)]
    const times = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').filter(Boolean)
    return times.length ? { created: times.at(-1), changed: times[0] } : null
  } catch {
    return null
  }
}

const hasTime = (entry) => entry?.changed.includes('T')

// Seit wann es einen Clip gibt und in welchem Baulauf er zuletzt entstand. Bekannte Zeiten bleiben,
// neu Gebautes bekommt now; Fehlendes und alte Einträge ohne Uhrzeit kommen aus lookup.
export function clipDates(previous, keys, rebuilt, now, lookup = () => null) {
  return Object.fromEntries([...keys].sort((a, b) => a.localeCompare(b)).map((key) => {
    const known = (hasTime(previous[key]) ? previous[key] : lookup(key) ?? previous[key]) ?? { created: now, changed: now }
    return [key, rebuilt.includes(key) ? { created: known.created, changed: now } : known]
  }))
}

export function statusMessage({ wanted, open, current }) {
  if (!open.length) return null
  if (!current.length) return `Sprachclips: noch keine gebaut (${wanted.length} Texte). Das Spiel nutzt die Browser-Stimme. Bauen mit: npm run voice`
  return `Sprachclips: ${open.length} von ${wanted.length} fehlen oder sind veraltet, dort spricht die Browser-Stimme. Bauen mit: npm run voice`
}
