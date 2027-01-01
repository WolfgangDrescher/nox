// Baut die Sprachclips mit ElevenLabs.
// Aufruf: npm run voice [-- --dry-run | --preview ["Textteil"] | --redo "Textteil" | --adopt | --dates | --check | --voices]
// Der Schlüssel steht als ELEVENLABS_API_KEY in der Umgebung oder in .env.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { CLIP_DIR, DATES_FILE, MANIFEST_FILE, buildTime, clipDates, clipFile, clipStatus, gitDates, previewClips, readConfig, readDates, statusMessage } from './voiceClips.js'

const API = process.env.ELEVENLABS_URL ?? 'https://api.elevenlabs.io'
const RETRIES = 4
const RETRY_MS = 5000

if (existsSync('.env')) process.loadEnvFile('.env')
const [command, argument] = process.argv.slice(2)
const config = readConfig()

function fail(message) {
  console.error(message)
  process.exit(1)
}

async function request(path, options = {}) {
  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey) fail('ELEVENLABS_API_KEY fehlt. In .env eintragen: ELEVENLABS_API_KEY=...')
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${API}${path}`, { ...options, headers: { 'xi-api-key': apiKey, ...options.headers } })
    if (response.ok) return response
    const isBusy = response.status === 429 || response.status >= 500
    if (!isBusy || attempt === RETRIES) fail(`ElevenLabs antwortet mit ${response.status}: ${await response.text()}`)
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt))
  }
}

async function listVoices() {
  const { voices } = await (await request('/v1/voices')).json()
  for (const voice of voices) console.log(`${voice.voice_id}  ${voice.name}  (${voice.labels?.language ?? '?'}, ${voice.category})`)
}

async function renderClip(clip) {
  const voice = config.voices[clip.speaker]
  const response = await request(`/v1/text-to-speech/${voice.id}?output_format=${config.format}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      text: clip.say,
      model_id: config.model,
      voice_settings: voice.settings,
      ...(config.language ? { language_code: config.language } : {}),
      ...(clip.context ? { previous_text: clip.context[0], next_text: clip.context[1] } : {}),
    }),
  })
  writeFileSync(clipFile(clip.key), Buffer.from(await response.arrayBuffer()))
}

// rebuilt: Schlüssel der in diesem Lauf gebauten Clips, sie bekommen die Zeit dieses Laufs
function writeManifest(clips, rebuilt = []) {
  const sorted = Object.fromEntries(clips.map((clip) => [clip.key, clip.source]).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(MANIFEST_FILE, `${JSON.stringify({ clips: sorted }, null, 2)}\n`)
  writeDates(Object.keys(sorted), rebuilt)
}

const startedAt = buildTime()

function writeDates(keys, rebuilt = []) {
  const dates = clipDates(readDates(), keys, rebuilt, startedAt, gitDates)
  writeFileSync(DATES_FILE, `${JSON.stringify({ clips: dates }, null, 2)}\n`)
}

// redo: Textteil, dessen Clips neu gebaut werden; preview: nur die Auswahl zum Probehören,
// mit pick alle Clips mit diesem Textteil, auch aktuelle
function plan({ redo = null, preview = false, pick = null } = {}) {
  const status = clipStatus(config)
  const again = redo ? status.current.filter((clip) => clip.text.includes(redo)) : []
  const chosen = preview ? previewClips(status.wanted, config, pick) : []
  const open = preview ? chosen.filter((clip) => pick || status.open.includes(clip)) : status.open
  return {
    todo: [...open, ...again],
    done: status.current.filter((clip) => !again.includes(clip)),
    // Beim Probehören bleibt alles andere unberührt
    orphans: preview ? [] : status.orphans,
  }
}

const describe = (clip, index, all) =>
  `${index + 1}/${all.length} ${clip.speaker}: ${clip.text.slice(0, 70)}${clip.say === clip.text ? '' : ` (gelesen als: ${clip.say})`}${clip.mood ? ` [${clip.mood}]` : ''}`

function dryRun() {
  const { todo, orphans } = plan()
  todo.forEach((clip, index) => console.log(describe(clip, index, todo)))
  const characters = todo.reduce((sum, clip) => sum + clip.say.length, 0)
  console.log(`Würde ${todo.length} Clips bauen (${characters} Zeichen) und ${orphans.length} überflüssige löschen. Nichts geändert.`)
}

async function render(options) {
  for (const [speaker, voice] of Object.entries(config.voices)) {
    if (!voice.id) fail(`In scripts/voice.config.json fehlt die Stimme für «${speaker}». Stimmen auflisten: npm run voice -- --voices`)
  }
  const { todo, done, orphans } = plan(options)
  mkdirSync(CLIP_DIR, { recursive: true })

  for (const [index, clip] of todo.entries()) {
    console.log(describe(clip, index, todo))
    await renderClip(clip)
    done.push(clip)
    writeManifest(done, [clip.key])
  }
  for (const key of orphans) rmSync(clipFile(key))
  writeManifest(done)
  console.log(`${todo.length} gebaut, ${orphans.length} überflüssige gelöscht, ${done.length} Clips insgesamt.`)
}

// Trägt vorhandene Dateien als aktuell ein, wenn das Verzeichnis verloren ging.
// Texte mit Lesehilfe bleiben offen, weil unklar ist, womit ihre Datei gebaut wurde.
function adopt() {
  const status = clipStatus(config)
  const found = status.open.filter((clip) => clip.say === clip.text && existsSync(clipFile(clip.key)))
  writeManifest([...status.current, ...found])
  console.log(`${found.length} vorhandene Dateien übernommen, ${status.open.length - found.length} Clips bleiben offen.`)
}

// Trägt fehlende Baulauf-Zeiten der vorhandenen Clips aus der Git-Geschichte nach, ohne etwas zu bauen
function fillDates() {
  const { current } = clipStatus(config)
  writeDates(current.map((clip) => clip.key))
  console.log(`Daten von ${current.length} Clips stehen in app/data/voiceDates.json.`)
}

// Halb gebaute Clips sind ein Fehler; ganz ohne Clips läuft das Spiel mit der Browser-Stimme
function check() {
  const status = clipStatus(config)
  const message = statusMessage(status)
  if (!message) return console.log(`Sprachclips: alle ${status.wanted.length} aktuell.`)
  if (status.current.length) fail(message)
  console.warn(message)
}

if (command === '--check') check()
else if (command === '--voices') await listVoices()
else if (command === '--dry-run') dryRun()
else if (command === '--adopt') adopt()
else if (command === '--dates') fillDates()
else if (command === '--preview') await render({ preview: true, pick: argument ?? null })
else if (command === '--redo' && !argument) fail('Nach --redo fehlt der Textteil.')
else if (command === '--redo') await render({ redo: argument })
else if (command) fail(`Unbekannte Option ${command}`)
else await render()
