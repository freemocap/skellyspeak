import { describe, expect, it } from 'vitest'
import { KINDS } from '../../../domain/world/land'
import { CLEAR } from '../art/palette'
import { WOODS, footOf, hillOf, isWest, mountainOn, plantsOf, treesIn } from './growth'
import { T } from './page'

const TILES = Array.from({ length: 1600 }, (_, n) => ({ x: n % 40, y: Math.floor(n / 40) }))

describe('what stands on the land of the map', () => {
  it('has a picture for every tree of every land, on both sides of the ocean', () => {
    for (const kind of KINDS) for (const west of [true, false]) for (const key of treesIn(kind, west)) for (const { art, ax, ay } of plantsOf(key)) {
      expect(art.data.some(tone => tone !== CLEAR), key).toBe(true)
      expect(ax).toBeLessThan(art.width)
      expect(ay).toBeLessThan(art.height)
    }
    expect(plantsOf('oak')).toBe(plantsOf('oak'))
  })

  it('grows cactus only in the Americas', () => {
    expect(treesIn('desert', isWest(-110))).toContain('cactus')
    expect(treesIn('desert', isWest(30))).not.toContain('cactus')
    expect(treesIn('jungle', true)).toBe(WOODS.jungle.list)
  })

  it('has mountains only on high land, some of them with snow, and always the same ones', () => {
    const range = (up: number, kind: (typeof KINDS)[number] = 'temperate') => TILES.flatMap(({ x, y }) => mountainOn(kind, up, x, y, x + 300, y + 777) ?? [])
    expect(range(0.3)).toEqual([])
    const [low, high] = [range(0.5), range(0.95)]
    expect(low.length).toBeGreaterThan(TILES.length * 0.15)
    expect(low.length).toBeLessThan(TILES.length * 0.35)
    expect(high.length).toBe(low.length)
    expect(low.every(({ snow }) => snow === 1)).toBe(true)
    expect(high.every(({ snow }) => snow < 1)).toBe(true)
    expect(range(0.5, 'ice').every(({ snow }) => snow < 0.2)).toBe(true)
    // The higher the land, the taller they are.
    const tall = (list: typeof low) => list.reduce((sum, { high }) => sum + high, 0) / list.length
    expect(tall(high)).toBeGreaterThan(tall(low) + 5)
    expect(range(0.95)).toEqual(high)
  })

  it('stands on its own tile, and no two in line', () => {
    const feet = TILES.map(({ x, y }) => footOf(x, y, x + 300, y + 777))
    feet.forEach((foot, n) => {
      expect(Math.abs(foot.x - (TILES[n].x + 0.5) * T)).toBeLessThanOrEqual(4.5)
      expect(Math.abs(foot.y - (TILES[n].y + 1) * T)).toBeLessThanOrEqual(3.5)
    })
    expect(new Set(feet.slice(0, 40).map(({ y }) => y)).size).toBeGreaterThan(20)
  })

  it('draws one picture for mountains that are nearly alike', () => {
    const peaks = TILES.flatMap(({ x, y }) => mountainOn('temperate', 0.95, x, y, x + 300, y + 777) ?? []), pictures = new Set(peaks.map(hillOf))
    expect(pictures.size).toBeGreaterThan(8)
    expect(pictures.size).toBeLessThan(peaks.length / 2)
  })
})
