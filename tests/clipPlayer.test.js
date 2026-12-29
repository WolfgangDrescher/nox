import { describe, expect, it, vi } from 'vitest'
import { createClipPlayer } from '../app/core/clipPlayer.js'

describe('Clip-Spieler', () => {
  function setup() {
    vi.useFakeTimers()
    const created = []
    class Audio {
      constructor(url) { this.url = url; this.paused = false; created.push(this) }
      play() { return Promise.resolve() }
      pause() { this.paused = true }
    }
    const player = createClipPlayer({ available: { a: 1 }, urlOf: (key) => `/${key}.mp3`, Audio })
    return { player, created }
  }

  it('blendet ein statt hart einzusetzen', () => {
    const { player, created } = setup()
    player.play('a', { rate: 1.2, volume: 0.8 })
    const [audio] = created
    expect(audio.volume).toBe(0)
    audio.onplaying()
    vi.advanceTimersByTime(10)
    expect(audio.volume).toBeGreaterThan(0)
    expect(audio.volume).toBeLessThan(0.8)
    vi.advanceTimersByTime(100)
    expect(audio.volume).toBeCloseTo(0.8)
    vi.useRealTimers()
  })

  it('blendet beim Abbrechen aus und hält erst dann an', async () => {
    const { player, created } = setup()
    const clip = player.play('a', { rate: 1, volume: 1 })
    const [audio] = created
    audio.onplaying()
    vi.advanceTimersByTime(100)
    clip.stop()
    expect(await clip.done).toBe('cut')
    expect(audio.paused).toBe(false)
    vi.advanceTimersByTime(100)
    expect(audio.volume).toBe(0)
    expect(audio.paused).toBe(true)
    vi.useRealTimers()
  })

  it('blendet vor dem Ende aus', () => {
    const { player, created } = setup()
    player.play('a', { rate: 1, volume: 1 })
    const [audio] = created
    audio.onplaying()
    vi.advanceTimersByTime(100)
    Object.assign(audio, { duration: 2, currentTime: 1.8 })
    audio.ontimeupdate()
    vi.advanceTimersByTime(110)
    expect(audio.volume).toBe(1)
    vi.advanceTimersByTime(60)
    expect(audio.volume).toBe(0)
    vi.useRealTimers()
  })
})
