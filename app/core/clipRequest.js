// Was das Bauskript für jeden Clip an den Sprachdienst schickt. Ohne Dateizugriff, damit auch die Prüfseite es zeigen kann.

import { hashText, listClips } from './clips.js'

// content: { texts, curriculum, mechanics, layout }, config: scripts/voice.config.json.
// source ändert sich, sobald Stimme, Modell oder Einstellungen wechseln: dann ist der Clip veraltet
export function clipRequests(content, config) {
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
