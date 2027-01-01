import { describe, expect, it } from 'vitest'
import { createVoice } from '../app/core/voice.js'
import { clipKey, listClips } from '../app/core/clips.js'
import voiceConfig from '../scripts/voice.config.json'
import layoutData from '../app/data/layout.json'
import { content, story } from './helpers.js'
import { buildTime, clipDates } from '../scripts/voiceClips.js'
import voiceManifest from '../app/data/voice.json'
import voiceDates from '../app/data/voiceDates.json'

function setup({ available = [], fails = false } = {}) {
  const heard = []
  const synth = {
    getVoices: () => [{ localService: true, lang: 'de-DE', voiceURI: 'anna' }],
    speak: (utterance) => { heard.push(`browser: ${utterance.text}`); queueMicrotask(() => utterance.onend()) },
    cancel() {},
  }
  class Utterance { constructor(text) { this.text = text } }
  const clips = {
    has: (key) => available.includes(key),
    play: (key) => { heard.push(`clip: ${key}`); return { done: Promise.resolve(fails ? 'failed' : 'end'), stop() {} } },
  }
  return { heard, voice: createVoice({ synth, Utterance, clips, clock: () => 0 }) }
}

describe('Stimme', () => {
  const key = clipKey(null, 'Hallo.')

  it('spielt den Clip, wenn es einen gibt', async () => {
    const { heard, voice } = setup({ available: [key] })
    expect(await voice.speak('Hallo.')).toBe('end')
    expect(heard).toEqual([`clip: ${key}`])
  })

  it('fällt ohne Clip auf die Browser-Stimme zurück', async () => {
    const { heard, voice } = setup()
    expect(await voice.speak('Hallo.')).toBe('end')
    expect(heard).toEqual(['browser: Hallo.'])
  })

  it('fällt auf die Browser-Stimme zurück, wenn der Clip nicht lädt', async () => {
    const { heard, voice } = setup({ available: [key], fails: true })
    expect(await voice.speak('Hallo.')).toBe('end')
    expect(heard).toEqual([`clip: ${key}`, 'browser: Hallo.'])
  })

  it('nimmt immer die Browser-Stimme, wenn das so eingestellt ist', async () => {
    const { heard, voice } = setup({ available: [key] })
    voice.configure({ voiceSource: 'system' })
    await voice.speak('Hallo.')
    expect(heard).toEqual(['browser: Hallo.'])
  })

  it('setzt einen Text aus den Clips seiner Sätze zusammen', async () => {
    const parts = [clipKey(null, 'Eine Reihe tiefer.'), clipKey(null, '4 Tasten weiter rechts.')]
    const { heard, voice } = setup({ available: parts })
    expect(await voice.speak('Eine Reihe tiefer. 4 Tasten weiter rechts.')).toBe('end')
    expect(heard).toEqual(parts.map((part) => `clip: ${part}`))
  })

  it('nimmt die Browser-Stimme, wenn der Clip eines Satzes fehlt', async () => {
    const { heard, voice } = setup({ available: [clipKey(null, 'Eine Reihe tiefer.')] })
    await voice.speak('Eine Reihe tiefer. 4 Tasten weiter rechts.')
    expect(heard).toEqual(['browser: Eine Reihe tiefer. 4 Tasten weiter rechts.'])
  })

  it('benennt Clips lesbar nach dem Anfang ihres Textes', () => {
    expect(clipKey(null, 'f')).toMatch(/^nox-f-[0-9a-f]{8}$/)
    expect(clipKey(null, 'ölfass')).toMatch(/^nox-oelfass-[0-9a-f]{8}$/)
    expect(clipKey(null, 'j, ö')).toMatch(/^nox-j-oe-[0-9a-f]{8}$/)
    expect(clipKey('erebos', 'Klopf, klopf.')).toMatch(/^erebos-klopf-klopf-[0-9a-f]{8}$/)
    const long = clipKey(null, 'Du bist Wachposten auf der Raumstation Kepler. Sie kreist weit draußen.')
    expect(long).toMatch(/^nox-du-bist-wachposten-auf-der-raumstation-[a-z-]*-[0-9a-f]{8}$/)
    expect(long.length).toBeLessThan(60)
    expect(clipKey(null, 'a')).not.toBe(clipKey(null, 'ä'))
  })

  it('hält die Clips der Figuren auseinander', () => {
    expect(clipKey('erebos', 'Hallo.')).not.toBe(key)
    expect(clipKey('nox', 'Hallo.')).toBe(key)
  })
})

describe('Liste der Sprachclips', () => {
  const clips = listClips({ ...content, layout: layoutData })
  const speakerOf = (text) => clips.find((clip) => clip.text === text)?.speaker

  it('enthält keine offenen Platzhalter und jeden Text einmal', () => {
    expect(clips.every((clip) => !clip.text.includes('{'))).toBe(true)
    expect(new Set(clips.map((clip) => clip.key)).size).toBe(clips.length)
  })

  it('gibt Erebos seine Zeilen und Nox den Rest', () => {
    expect(speakerOf(content.texts.lines.chatter[0])).toBe('erebos')
    expect(speakerOf(content.texts.lines.checkIntro)).toBe('nox')
    const spoken = content.texts.levels.s1l1.finale.find((entry) => entry.voice === 'erebos')
    expect(speakerOf(spoken.text)).toBe('erebos')
  })

  it('enthält die aufzählbaren zusammengesetzten Sätze', () => {
    const texts = clips.map((clip) => clip.text)
    expect(texts).toContain(story.line('teach', { char: 'f', presses: 2 }))
    expect(texts).not.toContain(story.line('teach', { char: 's', presses: 2 }))
    for (const part of ['Neue Sonde, neues Geschütz.', 'Linker Ringfinger.', 'Die Sonde braucht zwei Treffer.', 'Feuer, jetzt.', 'Eine Taste nach rechts.']) expect(texts).toContain(part)
    expect(texts).not.toContain('S.')
    for (const finger of Object.keys(content.texts.crew)) expect(texts).toContain(content.texts.crew[finger])
    expect(texts).toContain(story.line('resumeAt', { char: 'e' }))
    expect(texts).toContain('Eine Reihe tiefer.')
    expect(texts).toContain('4 Tasten weiter rechts.')
    expect(texts).not.toContain('Eine Reihe tiefer. 4 Tasten weiter rechts.')
    expect(texts).not.toContain('Befördert. Du bist jetzt Wachposten.')
    expect(texts).toContain('Enter: Mission 2: Notstrom. Escape: Menü.')
  })

  it('enthält Wörter, einzelne Buchstaben und buchstabierte Folgen', () => {
    expect(speakerOf('see')).toBe('nox')
    expect(speakerOf('f')).toBe('nox')
    expect(speakerOf('j, ö')).toBe('nox')
  })
})

describe('Stimmungen', () => {
  it('nennt in den Spieltexten nur Stimmungen, die das Bauskript kennt', () => {
    const known = Object.keys(voiceConfig.moods)
    const used = listClips({ ...content, layout: layoutData }).map((clip) => clip.mood).filter(Boolean)
    expect(used.length).toBeGreaterThan(0)
    for (const mood of used) expect(known).toContain(mood)
    for (const voice of Object.values(voiceConfig.voices)) expect(known).toContain(voice.mood)
  })
})

describe('Daten der Sprachclips', () => {
  const known = { a: { created: '2026-01-01', changed: '2026-02-01' } }

  it('behält bekannte Zeiten, gibt neu Gebautem die Zeit des Laufs und holt Fehlendes aus der Git-Geschichte', () => {
    const timed = { a: { created: '2026-01-01T08:00', changed: '2026-02-01T09:30' }, d: { created: '2026-01-01T08:00', changed: '2026-02-01T09:30' } }
    const fromGit = (key) => (key === 'b' ? { created: '2026-03-01T10:00', changed: '2026-03-02T11:00' } : null)
    expect(clipDates(timed, ['c', 'a', 'b', 'd'], ['c', 'd'], '2026-05-05T12:00', fromGit)).toEqual({
      a: { created: '2026-01-01T08:00', changed: '2026-02-01T09:30' },
      b: { created: '2026-03-01T10:00', changed: '2026-03-02T11:00' },
      c: { created: '2026-05-05T12:00', changed: '2026-05-05T12:00' },
      d: { created: '2026-01-01T08:00', changed: '2026-05-05T12:00' },
    })
  })

  it('ersetzt alte Einträge ohne Uhrzeit aus der Git-Geschichte und behält sie, wenn Git nichts weiß', () => {
    const fromGit = (key) => (key === 'a' ? { created: '2026-01-01T08:00', changed: '2026-02-01T09:30' } : null)
    expect(clipDates({ ...known, b: known.a }, ['a', 'b'], [], '2026-05-05T12:00', fromGit)).toEqual({
      a: { created: '2026-01-01T08:00', changed: '2026-02-01T09:30' },
      b: known.a,
    })
  })

  it('schreibt die Zeit eines Laufs in Ortszeit auf die Minute', () => {
    expect(buildTime(new Date(2027, 0, 1, 21, 5, 40))).toBe('2027-01-01T21:05')
  })

  it('lässt entfernte Clips weg', () => {
    expect(clipDates(known, [], [], '2026-05-05')).toEqual({})
  })

  it('kennt zu jedem gebauten Clip ein Datum, und «geändert» liegt nie vor «seit»', () => {
    for (const [key, { created, changed }] of Object.entries(voiceDates.clips)) {
      expect(Object.keys(voiceManifest.clips)).toContain(key)
      expect(created <= changed, key).toBe(true)
    }
  })
})

describe('Sätze aus Bausteinen', () => {
  it('spielt Finger, Weg und Taste als einzelne Clips und nimmt für die Taste den Clip des Buchstabens', async () => {
    const parts = ['Linker Zeigefinger.', 'Eine Reihe nach oben.', 'r']
    const { voice, heard } = setup({ available: parts.map((text) => clipKey(null, text)) })
    expect(await voice.speak('Linker Zeigefinger. Eine Reihe nach oben. R.')).toBe('end')
    expect(heard).toEqual(parts.map((text) => `clip: ${clipKey(null, text)}`))
  })

  it('liest den ganzen Satz mit der Browser-Stimme, sobald ein Baustein fehlt', async () => {
    const { voice, heard } = setup({ available: [clipKey(null, 'Linker Zeigefinger.')] })
    await voice.speak('Linker Zeigefinger. R.')
    expect(heard).toEqual(['browser: Linker Zeigefinger. R.'])
  })
})
