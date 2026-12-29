// Tonbelegung: jede Taste hat eine feste, gleichstufig gestimmte Tonhöhe und Stereoposition.

export function midiOfKey(key, toneMap) {
  if (key.char in toneMap.keyOverrides) return toneMap.keyOverrides[key.char]
  const steps = toneMap.scaleSteps
  const octave = Math.floor(key.column / steps.length)
  const degree = ((key.column % steps.length) + steps.length) % steps.length
  return toneMap.baseMidi + 12 * octave + steps[degree] + toneMap.rowSemitones[key.row]
}

export function frequencyOfMidi(midi, referencePitch) {
  return referencePitch * 2 ** ((midi - 69) / 12)
}

export function panOfColumn(column, stereo, swapSides = false) {
  const position = (column - stereo.centerColumn) / stereo.columnsPerSide
  const pan = Math.max(-1, Math.min(1, position)) * stereo.maxPan
  return swapSides ? -pan : pan
}
