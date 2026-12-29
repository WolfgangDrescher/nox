// Klangerzeugung über Web Audio: Tastentöne, Geräusche und Raum, alles aus den Klangdaten.

import { midiOfKey, frequencyOfMidi, panOfColumn } from './tuning.js'

const SILENCE_FADE = 0.04

export function createAudio(context, sound, layout) {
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

  const noise = noiseBuffer(2)
  const waves = new Map()
  let referencePitch = tuning.defaultReference
  let toneMap = tuning.maps[tuning.defaultMap]
  let swapSides = false
  let world = null
  let ambience = null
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

  function output(pan) {
    const gain = context.createGain()
    const panner = context.createStereoPanner()
    panner.pan.value = pan
    gain.connect(panner)
    panner.connect(bus)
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

  function playTone(spec, midi, pan, start) {
    const oscillator = context.createOscillator()
    const gain = output(pan)
    oscillator.setPeriodicWave(waveOf(spec.partials))
    oscillator.frequency.value = frequencyOfMidi(midi, referencePitch)
    oscillator.connect(gain)
    oscillator.start(start)
    oscillator.stop(shape(gain.gain, start, spec))
    track(oscillator, gain)
  }

  function playNoise(spec, pan, start) {
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = output(pan)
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
    track(source, gain)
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

  function sfx(name, char = null, delay = 0) {
    const pan = panOfChar(char)
    for (const layer of sound.sfx[name]) {
      const start = context.currentTime + delay + (layer.at ?? 0)
      if (layer.noise) playNoise(layer, pan, start)
      else playTone(layer, layer.tone, pan, start)
    }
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

  function configure(settings) {
    master.gain.value = settings.soundVolume
    referencePitch = settings.referencePitch ?? tuning.defaultReference
    toneMap = tuning.maps[settings.toneMap] ?? tuning.maps[tuning.defaultMap]
    swapSides = settings.swapSides
  }

  return {
    keyTone,
    sfx,
    silence,
    signal,
    setWorld,
    startAmbience,
    stopAmbience,
    configure,
    suspend: () => context.suspend(),
    resume: () => context.resume(),
  }
}
