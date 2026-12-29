// Tastatureingabe: physische Position (code) und erzeugtes Zeichen (key) getrennt auswerten.

const CONTROLS = { Escape: 'pause', Tab: 'status', Backspace: 'repeat' }
const CONFIRM = { Enter: 'Enter', NumpadEnter: 'Enter', Space: 'Space' }
const DIGIT = /^[0-9]$/

export function classifyKey(event, layout) {
  const { code, key } = event
  if (event.repeat) return { kind: 'ignored', handled: true }
  if (key === 'Control') return { kind: 'silence', handled: false }
  if (event.ctrlKey || event.altKey || event.metaKey) return { kind: 'ignored', handled: false }

  const control = CONTROLS[code] || CONTROLS[key]
  if (control) return { kind: 'control', action: control, handled: true }
  if (CONFIRM[code] || key === 'Enter') return { kind: 'key', code: CONFIRM[code] || 'Enter', handled: true }

  if (code && code.startsWith('Numpad')) return { kind: 'numpad', handled: true }
  const physical = layout.keyByCode(code)
  if (physical) {
    // Eingebetteter Ziffernblock, der per Software umbelegt: Buchstabentaste liefert Ziffer
    if (physical.row !== 'digits' && DIGIT.test(key)) return { kind: 'numpad', handled: true }
    return { kind: 'key', code, char: physical.char, handled: true }
  }
  // Zeichen ohne physische Taste, zum Beispiel von den Tasten einer Braillezeile
  if ((!code || code === 'Unidentified') && key && key.length === 1) return { kind: 'foreign', handled: true }
  return { kind: 'ignored', handled: false }
}

export function attachInput(element, layout, { onDown, onUp }) {
  const down = (event) => {
    const input = classifyKey(event, layout)
    if (input.handled) event.preventDefault()
    if (input.kind !== 'ignored') onDown(input)
  }
  const up = (event) => onUp(CONFIRM[event.code] || event.code)
  element.addEventListener('keydown', down)
  element.addEventListener('keyup', up)
  return () => {
    element.removeEventListener('keydown', down)
    element.removeEventListener('keyup', up)
  }
}
