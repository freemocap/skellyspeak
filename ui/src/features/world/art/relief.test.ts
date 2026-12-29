import { describe, expect, it } from 'vitest'
import { CLEAR, RAMPS } from './palette'
import { heightOf, mountainSprite, raiseRange, type Peak } from './relief'

const peak = (x: number, y: number, more: Partial<Peak> = {}): Peak => ({ x, y, reach: 44, high: 40, seed: 3, snow: 0.6, rock: RAMPS.stone, grass: RAMPS.meadow, ...more })
const GRASS = RAMPS.meadow[3]
/** A patch of ground with mountains on it. `gx`, `gy` say where in the world it lies. */
function land(width: number, height: number, gx: number, gy: number, peaks: readonly Peak[]) {
  const pixels = new Uint32Array(width * height).fill(GRASS), depth = Int16Array.from({ length: width * height }, (_, n) => Math.floor(n / width))
  raiseRange(pixels, depth, width, height, peaks.map(one => ({ ...one, x: one.x - gx, y: one.y - gy })), { gx, gy, below: 80, dim: () => null })
  return { pixels, depth }
}
const RANGE = [peak(90, 70), peak(140, 84, { seed: 8, high: 52, reach: 58 }), peak(196, 66, { seed: 21, snow: 1 }), peak(60, 118, { seed: 5, high: 30, reach: 30 })]

describe('mountains', () => {
  it('are highest in the middle, and end where they reach', () => {
    const one = peak(0, 0)
    expect(heightOf(one, 0, 0)).toBeGreaterThan(one.high * 0.85)
    for (let turn = 0; turn < 24; turn += 1) {
      const [x, y] = [Math.cos(turn / 24 * Math.PI * 2), Math.sin(turn / 24 * Math.PI * 2)]
      expect(heightOf(one, x * one.reach * 1.06, y * one.reach * 1.06 / 1.62)).toBe(0)
      expect(heightOf(one, x * one.reach * 0.5, y * one.reach * 0.5 / 1.62)).toBeLessThan(one.high)
    }
  })

  it('go on from one patch of ground to the next as one range', () => {
    const [whole, left, right] = [land(256, 160, 0, 0, RANGE), land(128, 160, 0, 0, RANGE), land(128, 160, 128, 0, RANGE)]
    let raised = 0
    for (let y = 0; y < 160; y += 1) for (let x = 0; x < 256; x += 1) {
      const part = x < 128 ? left : right
      if (part.pixels[y * 128 + x % 128] !== whole.pixels[y * 256 + x]) throw new Error(`They differ at ${x},${y}.`)
      raised += Number(whole.pixels[y * 256 + x] !== GRASS)
    }
    expect(raised).toBeGreaterThan(4000)
  })

  it('reach up into the patch above the one that they stand in', () => {
    const [whole, above] = [land(256, 160, 0, 0, RANGE), land(256, 60, 0, 0, RANGE)]
    expect(above.pixels).toEqual(whole.pixels.slice(0, 256 * 60))
  })

  it('hide whatever stands behind them, and nothing in front', () => {
    const { depth } = land(256, 160, 0, 0, [peak(128, 100)])
    // Above its foot the picture belongs to the mountain, which stands farther down.
    expect(depth[80 * 256 + 128]).toBeGreaterThan(80)
    expect(depth[150 * 256 + 128]).toBe(150)
  })

  it('have snow only above their snow line, and none at all where it is warm', () => {
    const white = (snow: number) => { const { art } = mountainSprite({ wide: 64, high: 48, seed: 3, snow }); return art.data.reduce((sum, tone) => sum + Number(RAMPS.snow.slice(3).includes(tone)), 0) }
    expect(white(1)).toBe(0)
    expect(white(0.6)).toBeGreaterThan(20)
    expect(white(0.2)).toBeGreaterThan(white(0.6))
  })

  it('make a picture without anything empty around it, that stands on its foot', () => {
    for (const seed of [1, 2, 3, 40]) {
      const { art, ax, ay } = mountainSprite({ wide: 48, high: 34, seed, snow: 0.7 })
      const row = (y: number) => art.data.subarray(y * art.width, (y + 1) * art.width).some(tone => tone !== CLEAR)
      expect(row(0)).toBe(true)
      expect(row(art.height - 1)).toBe(true)
      expect(ax).toBeGreaterThan(0)
      expect(ax).toBeLessThan(art.width)
      expect(ay).toBeGreaterThan(art.height / 2)
      expect(ay).toBeLessThan(art.height)
      expect(art.data.every(tone => tone === CLEAR || tone >>> 24 === 255)).toBe(true)
    }
  })
})
