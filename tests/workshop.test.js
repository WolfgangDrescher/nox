import { existsSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import workshopData from '../app/data/workshop.json'
import soundData from '../app/data/sound.json'
import { skinnedSound } from '../app/core/audio.js'
import { createWorkshop } from '../app/core/workshop.js'
import { createDefaultSave, migrateSave } from '../app/core/storage.js'

const { items } = workshopData
// Grober Ertrag eines Durchgangs einer Mission, siehe Preisstaffel in der README
const RUN_SCRAP = 5000

describe('Aufnahmen', () => {
  it('klingen alle, wenn mehrere Artikel zugleich eingeschaltet sind', () => {
    const active = Object.keys(soundData.skins)
    for (const id of active) {
      for (const [name, entry] of Object.entries(soundData.skins[id].samples ?? {})) {
        expect(skinnedSound(soundData, active, 'samples', name), id).toBe(entry)
      }
    }
    expect(skinnedSound(soundData, ['duck'], 'samples', 'impulse')).toBeUndefined()
  })

  it('nennt nur Dateien, die in public/sfx liegen, und hat zu jeder ein erzeugtes Geräusch als Ersatz', () => {
    for (const skin of Object.values(soundData.skins)) {
      for (const [name, entry] of Object.entries(skin.samples ?? {})) {
        expect(Object.keys({ ...soundData.sfx, ...skin.sfx })).toContain(name)
        for (const file of entry.files) expect(existsSync(new URL(`../public/sfx/${file}`, import.meta.url)), file).toBe(true)
      }
    }
  })
})

describe('Werkstatt', () => {
  it('verkauft nur, wofür der Schrott reicht, und schaltet Gekauftes gleich ein', () => {
    const save = createDefaultSave()
    const workshop = createWorkshop(items, save)
    const [cheapest] = [...items].sort((a, b) => a.price - b.price)
    expect(workshop.buy(cheapest.id)).toBe(false)
    expect(workshop.missing(cheapest.id)).toBe(cheapest.price)
    save.scrap = cheapest.price + 10
    expect(workshop.buy(cheapest.id)).toBe(true)
    expect(save.scrap).toBe(10)
    expect(save.workshop).toEqual({ owned: [cheapest.id], active: [cheapest.id] })
    expect(workshop.buy(cheapest.id)).toBe(false)
  })

  it('lässt Gekauftes aus- und wieder einschalten, ohne dass es verloren geht oder etwas kostet', () => {
    const save = createDefaultSave()
    save.scrap = 100000
    const workshop = createWorkshop(items, save)
    workshop.buy(items[0].id)
    const scrap = save.scrap
    workshop.toggle(items[0].id)
    expect(save.workshop).toEqual({ owned: [items[0].id], active: [] })
    workshop.toggle(items[0].id)
    expect(workshop.isActive(items[0].id)).toBe(true)
    expect(save.scrap).toBe(scrap)
    expect(workshop.toggle(items[1].id)).toBe(false)
  })

  it('hält die ersten Artikel mit den vorhandenen Missionen erreichbar: der günstigste nach einem Durchgang, alle nach etwa zehn', () => {
    const prices = items.map((item) => item.price).sort((a, b) => a - b)
    expect(prices[0]).toBeLessThanOrEqual(RUN_SCRAP)
    expect(prices.reduce((sum, price) => sum + price, 0)).toBeLessThanOrEqual(10 * RUN_SCRAP)
  })

  it('hat zu jedem Artikel Klangdaten und lässt die Tastentöne unberührt', () => {
    for (const item of items) expect(Object.keys(soundData.skins)).toContain(item.id)
    for (const skin of Object.values(soundData.skins)) {
      expect(Object.keys(skin).every((part) => ['sfx', 'samples'].includes(part))).toBe(true)
      for (const name of Object.keys({ ...skin.sfx, ...skin.samples })) expect(Object.keys(soundData.sfx)).toContain(name)
    }
  })

  it('schreibt einem älteren Spielstand die bisherigen Punkte als Schrott gut', () => {
    const old = { ...createDefaultSave(), version: 1, xp: 12345 }
    delete old.scrap
    delete old.workshop
    const save = migrateSave(old)
    expect(save).toMatchObject({ version: 2, xp: 12345, scrap: 12345, workshop: { owned: [], active: [] } })
    expect(save.settings.musicVolume).toBe(0.5)
  })
})
