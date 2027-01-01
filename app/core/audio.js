// Klangerzeugung über Web Audio: Tastentöne, Geräusche und Raum, alles aus den Klangdaten.

import { midiOfKey, frequencyOfMidi, panOfColumn } from './tuning.js'

const SILENCE_FADE = 0.04
const MUSIC_LOOKAHEAD = 0.3
const MUSIC_TICK_MS = 80

// sampleUrl: Adresse einer Aufnahme aus public/sfx; ohne sie klingen alle Geräusche erzeugt
// Was der zuletzt eingeschaltete Artikel, der dieses Geräusch ersetzt, dafür hinterlegt hat
export const skinnedSound = (sound, skins, part, name) =>
  skins.map((id) => sound.skins[id]?.[part]?.[name]).filter(Boolean).at(-1)

export function createAudio(context, sound, layout, { sampleUrl = null } = {}) {
  const { tuning, stereo } = sound
  const master = context.createGain()
  const bus = context.createGain()
  const reverb = context.createConvolver()
  const reverbLevel = context.createGain()
  bus.connect(master)
  bus.connect(reverb)
  reverb.connect(reverbLevel)
  reverbLevel.connect(master)
  master.connect(context.destination)
  reverbLevel.gain.value = 0
  // Musik hat eine eigene Lautstärke und bleibt von silence() unberührt
  const musicBus = context.createGain()
  musicBus.gain.value = 0
  musicBus.connect(context.destination)

  const noise = noiseBuffer(2)
  const waves = new Map()
  let referencePitch = tuning.defaultReference
  let toneMap = tuning.maps[tuning.defaultMap]
  let swapSides = false
  let world = null
  let ambience = null
  let skins = []
  // Geladene Aufnahmen je Dateiname; eine fehlende Datei bleibt ohne Eintrag
  const samples = new Map()
  let music = null
  let musicVolume = 0
  // Laufende und vorgemerkte Klänge, damit silence() sie abbrechen kann
  const playing = new Set()

  function noiseBuffer(seconds, decay = 0, channels = 1) {
    const length = Math.floor(context.sampleRate * seconds)
    const buffer = context.createBuffer(channels, length, context.sampleRate)
    for (let channel = 0; channel < channels; channel++) {
      const samples = buffer.getChannelData(channel)
      for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay
    }
    return buffer
  }

  function waveOf(partials) {
    const id = partials.join()
    if (!waves.has(id)) {
      const amplitudes = new Float32Array([0, ...partials])
      waves.set(id, context.createPeriodicWave(new Float32Array(amplitudes.length), amplitudes))
    }
    return waves.get(id)
  }

  // Weich einschwingende, exponentiell ausklingende Hüllkurve; liefert das Ende des Klangs
  function shape(gain, start, { attack, decay, level }) {
    gain.setValueAtTime(0, start)
    gain.linearRampToValueAtTime(level, start + attack)
    gain.setTargetAtTime(0, start + attack, decay / 4)
    return start + attack + decay * 2
  }

  function output(pan, destination = bus) {
    const gain = context.createGain()
    const panner = context.createStereoPanner()
    panner.pan.value = pan
    gain.connect(panner)
    panner.connect(destination)
    return gain
  }

  function track(source, gain) {
    const entry = { source, gain }
    playing.add(entry)
    source.onended = () => playing.delete(entry)
  }

  // Bricht alle Töne und Geräusche ab, kurz ausgeblendet statt hart geschnitten
  function silence() {
    const now = context.currentTime
    for (const { source, gain } of playing) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0, now, SILENCE_FADE / 4)
      source.stop(now + SILENCE_FADE)
    }
    playing.clear()
  }

  // spread: zufällige Abweichung in Halbtönen, bend: Gleiten der Tonhöhe bis zum Ende des Klangs
  function playTone(spec, midi, pan, start, destination = bus) {
    const oscillator = context.createOscillator()
    const gain = output(pan, destination)
    const from = midi + (Math.random() * 2 - 1) * (spec.spread ?? 0)
    oscillator.setPeriodicWave(waveOf(spec.partials))
    oscillator.frequency.setValueAtTime(frequencyOfMidi(from, referencePitch), start)
    const end = shape(gain.gain, start, spec)
    if (spec.bend) oscillator.frequency.exponentialRampToValueAtTime(frequencyOfMidi(from + spec.bend, referencePitch), end)
    oscillator.connect(gain)
    oscillator.start(start)
    oscillator.stop(end)
    if (destination === bus) track(oscillator, gain)
  }

  function playNoise(spec, pan, start, destination = bus) {
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = output(pan, destination)
    source.buffer = noise
    source.loop = true
    filter.type = spec.noise
    filter.Q.value = spec.q
    filter.frequency.setValueAtTime(spec.freq[0], start)
    filter.frequency.exponentialRampToValueAtTime(spec.freq[1], start + spec.attack + spec.decay)
    source.connect(filter)
    filter.connect(gain)
    source.start(start, Math.random() * 1.5)
    source.stop(shape(gain.gain, start, spec))
    if (destination === bus) track(source, gain)
  }

  const panOfChar = (char) => (char ? panOfColumn(layout.keyByChar(char).column, stereo, swapSides) : 0)

  function keyTone(char, role = 'hit', delay = 0, gain = 1) {
    const key = layout.keyByChar(char)
    const row = world.rows[key.row]
    const variant = world.roles[role]
    const spec = {
      partials: variant.partials ?? row.partials,
      attack: variant.attack ?? row.attack,
      decay: row.decay * (variant.decayFactor ?? 1),
      level: row.level * variant.level * gain,
    }
    playTone(spec, midiOfKey(key, toneMap), panOfChar(char), context.currentTime + delay)
  }

  const playLayers = (layers, pan, at, destination) => {
    for (const layer of layers) {
      const start = at + (layer.at ?? 0)
      if (layer.noise) playNoise(layer, pan, start, destination)
      else playTone(layer, layer.tone, pan, start, destination)
    }
  }

  const skinned = (part, name) => skinnedSound(sound, skins, part, name)

  function loadSamples() {
    if (!sampleUrl) return
    // Alle Aufnahmen gleich laden, damit auch die Kostprobe in der Werkstatt sie schon hat
    const entries = Object.values(sound.skins).flatMap((skin) => Object.values(skin.samples ?? {}))
    for (const file of entries.flatMap((entry) => entry.files)) {
      if (samples.has(file)) continue
      samples.set(file, null)
      fetch(sampleUrl(file))
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(file))))
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => samples.set(file, buffer))
        .catch(() => {})
    }
  }

  // Eine Aufnahme ersetzt das erzeugte Geräusch, sobald sie geladen ist; mehrere wechseln zufällig ab
  function playSample(name, pan, start) {
    const entry = skinned('samples', name)
    const buffers = (entry?.files ?? []).map((file) => samples.get(file)).filter(Boolean)
    if (!buffers.length) return false
    const source = context.createBufferSource()
    source.buffer = buffers[Math.floor(Math.random() * buffers.length)]
    const gain = output(pan)
    gain.gain.value = entry.level
    source.connect(gain)
    track(source, gain)
    source.start(start)
    return true
  }

  function sfx(name, char = null, delay = 0) {
    const start = context.currentTime + delay
    if (playSample(name, panOfChar(char), start)) return
    playLayers(skinned('sfx', name) ?? sound.sfx[name], panOfChar(char), start)
  }

  function stopMusic() {
    if (!music) return
    clearInterval(music.timer)
    music = null
    musicBus.gain.setTargetAtTime(0, context.currentTime, 0.08)
  }

  // Spielt die genannten Spuren eines Stücks in Schleife; Noten werden kurz im Voraus vorgemerkt
  function startMusic(id, trackNames) {
    stopMusic()
    const piece = sound.music[id]
    const stepSeconds = 60 / piece.bpm / piece.stepsPerBeat
    const tracks = trackNames.map((name) => piece.tracks[name])
    const state = { nextStep: 0, nextAt: context.currentTime + 0.1 }
    musicBus.gain.cancelScheduledValues(context.currentTime)
    musicBus.gain.setTargetAtTime(musicVolume, context.currentTime, 0.3)
    const schedule = () => {
      while (state.nextAt < context.currentTime + MUSIC_LOOKAHEAD) {
        const step = state.nextStep % piece.steps
        for (const part of tracks) {
          for (const [at, pitch] of part.notes) {
            if (at !== step) continue
            if (part.kit) playLayers(piece.kit[pitch], part.pan ?? 0, state.nextAt, musicBus)
            else playTone(part, pitch, part.pan ?? 0, state.nextAt, musicBus)
          }
        }
        state.nextStep += 1
        state.nextAt += stepSeconds
      }
    }
    schedule()
    music = { timer: setInterval(schedule, MUSIC_TICK_MS) }
  }

  // Seitentest: bewusst ganz auf einer Seite, anders als alle Spielklänge
  function signal(side) {
    const pan = (side === 'left' ? -1 : 1) * (swapSides ? -1 : 1)
    const { midi, repeats, gap } = sound.signal
    for (let i = 0; i < repeats; i++) playTone(sound.signal, midi, pan, context.currentTime + i * gap)
  }

  function setWorld(id) {
    world = sound.worlds[id]
    reverb.buffer = noiseBuffer(world.reverb.seconds, world.reverb.decay, 2)
    reverbLevel.gain.value = world.reverb.wet
  }

  function stopAmbience() {
    ambience?.stop()
    ambience = null
  }

  // Leises, tonloses Grundrauschen der Klangwelt
  function startAmbience() {
    stopAmbience()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    ambience = context.createBufferSource()
    ambience.buffer = noise
    ambience.loop = true
    filter.type = 'lowpass'
    filter.frequency.value = world.ambience.cutoff
    gain.gain.value = world.ambience.level
    ambience.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    ambience.start()
  }

  function configure(settings, activeSkins = []) {
    skins = activeSkins
    loadSamples()
    musicVolume = settings.musicVolume * settings.soundVolume
    if (music) musicBus.gain.setTargetAtTime(musicVolume, context.currentTime, 0.1)
    master.gain.value = settings.soundVolume
    referencePitch = settings.referencePitch ?? tuning.defaultReference
    toneMap = tuning.maps[settings.toneMap] ?? tuning.maps[tuning.defaultMap]
    swapSides = settings.swapSides
  }

  return {
    keyTone,
    sfx,
    silence,
    startMusic,
    stopMusic,
    signal,
    setWorld,
    startAmbience,
    stopAmbience,
    configure,
    suspend: () => context.suspend(),
    resume: () => context.resume(),
  }
}
