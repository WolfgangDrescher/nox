import { describe, it, expect } from 'vitest'
import { layout } from './helpers.js'
import { classifyKey } from '../app/core/input.js'

const classify = (event) => classifyKey({ repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...event }, layout)

describe('Tastatureingabe', () => {
  it('wertet die physische Position, nicht das erzeugte Zeichen', () => {
    expect(classify({ code: 'Semicolon', key: 'ö' })).toMatchObject({ kind: 'key', char: 'ö' })
    expect(classify({ code: 'KeyY', key: 'z' })).toMatchObject({ kind: 'key', char: 'z' })
    expect(classify({ code: 'KeyA', key: 'A' })).toMatchObject({ kind: 'key', char: 'a' })
    expect(classify({ code: 'Minus', key: 'ß' })).toMatchObject({ kind: 'key', char: 'ß' })
  })

  it('erkennt den eingebetteten Ziffernblock, statt Fehler zu werten', () => {
    expect(classify({ code: 'Numpad1', key: '1' }).kind).toBe('numpad')
    expect(classify({ code: 'KeyJ', key: '1' }).kind).toBe('numpad')
    expect(classify({ code: 'Digit1', key: '1' }).kind).toBe('key')
  })

  it('reicht Escape, Tabulator und Rücktaste als Spielbefehle durch', () => {
    expect(classify({ code: 'Escape', key: 'Escape' })).toMatchObject({ kind: 'control', action: 'pause' })
    expect(classify({ code: 'Tab', key: 'Tab' })).toMatchObject({ kind: 'control', action: 'status' })
    expect(classify({ code: 'Backspace', key: 'Backspace' })).toMatchObject({ kind: 'control', action: 'repeat' })
    expect(classify({ code: '', key: 'Escape' })).toMatchObject({ kind: 'control', action: 'pause' })
  })

  it('lässt Browser- und Screenreader-Kürzel in Ruhe', () => {
    expect(classify({ code: 'KeyR', key: 'r', ctrlKey: true })).toEqual({ kind: 'ignored', handled: false })
    expect(classify({ code: 'F5', key: 'F5' })).toEqual({ kind: 'ignored', handled: false })
    expect(classify({ code: 'CapsLock', key: 'CapsLock' })).toEqual({ kind: 'ignored', handled: false })
    expect(classify({ code: 'ControlLeft', key: 'Control', ctrlKey: true }).kind).toBe('silence')
  })

  it('ignoriert die automatische Tastenwiederholung', () => {
    expect(classify({ code: 'KeyF', key: 'f', repeat: true })).toEqual({ kind: 'ignored', handled: true })
  })

  it('meldet Zeichen ohne physische Taste als fremde Eingabe', () => {
    expect(classify({ code: '', key: 'd' }).kind).toBe('foreign')
    expect(classify({ code: 'Unidentified', key: 'd' }).kind).toBe('foreign')
  })

  it('kennt Enter und Leertaste', () => {
    expect(classify({ code: 'Enter', key: 'Enter' })).toMatchObject({ kind: 'key', code: 'Enter' })
    expect(classify({ code: 'NumpadEnter', key: 'Enter' })).toMatchObject({ kind: 'key', code: 'Enter' })
    expect(classify({ code: 'Space', key: ' ' })).toMatchObject({ kind: 'key', code: 'Space' })
  })
})
