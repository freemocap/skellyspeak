import { describe, expect, it } from 'vitest'
import { layouts, planAt } from '../../../tests/fixtures/town'
import { COUNTRY, layOutskirts, type Country } from './outskirts'
import { overgrow } from './thorns'
import { TOWN_SETTINGS, groundAt, layTown, type Ground, type Patches, type TownMap, type TownSetting } from './town'
import { layWild } from './wild'

const SEEDS = [3, 2480, 14865, 52021]
/** The country around a village where all or some of the places are still closed. */
function around(setting: TownSetting, seed: number, closed: (archetypeId: string) => Patches | undefined = () => undefined): { map: TownMap; country: Country } {
  const [, layout] = layouts[seed % layouts.length], plan = planAt(layout, seed, 2)
  const map = layTown({ ...plan, setting, variant: seed % 8, slots: plan.slots.map(slot => ({ ...slot, thorns: closed(slot.archetypeId) })) }), { tiles, thickets } = overgrow(map, seed)
  return { map, country: layOutskirts(map, tiles, seed, thickets) }
}
const each = ({ left, top, map: { width, height } }: Country, visit: (x: number, y: number) => void) => { for (let y = -top; y < height - top; y += 1) for (let x = -left; x < width - left; x += 1) visit(x, y) }
const ground = ({ left, top, map }: Country, x: number, y: number): Ground => map.ground[(y + top) * map.width + x + left]
const held = ({ left, top, map, held }: Country, x: number, y: number): boolean => held[(y + top) * map.width + x + left] === 1
const away = (map: TownMap, x: number, y: number) => Math.max(0, -x, x - map.width + 1, -y, y - map.height + 1)

describe.each(TOWN_SETTINGS)('the country around a village that is a %s', setting => {
  it('is as large as anybody can look, with the village as it is in the middle', () => {
    const { map, country } = around(setting, SEEDS[0])
    expect([country.map.width, country.map.height]).toEqual([COUNTRY.width, COUNTRY.height])
    expect(Math.abs(country.left * 2 + map.width - COUNTRY.width)).toBeLessThanOrEqual(1)
    for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) expect(ground(country, x, y)).toBe(groundAt(map, x, y))
  })

  it('has no brambles in it once every place is free', () => {
    for (const seed of SEEDS) {
      const { country } = around(setting, seed)
      expect(country.thickets).toEqual([])
      expect(country.held.some(Boolean)).toBe(false)
    }
  })

  it('is theirs all over as long as nobody there has spoken yet', () => {
    const { map, country } = around(setting, SEEDS[1], () => ({ gone: 0, all: 3 }))
    each(country, (x, y) => { if (away(map, x, y) > 0) expect(held(country, x, y)).toBe(true) })
    expect(country.thickets.length).toBeGreaterThan(100)
  })

  it('has them only behind a place that is still closed, and none far off', () => {
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed, id => id === 'workshop' ? { gone: 0, all: 3 } : undefined), shop = map.plots.find(({ archetypeId }) => archetypeId === 'workshop')
      if (!shop) continue
      let [theirs, free] = [0, 0]
      each(country, (x, y) => {
        if (away(map, x, y) === 0) return
        if (!held(country, x, y)) { free += 1; return }
        theirs += 1
        expect(away(map, x, y), `seed ${seed}, at ${x},${y}`).toBeLessThan(18)
        // Nobody else is nearer to it than whoever is still closed in.
        const far = (door: { x: number; y: number }) => Math.hypot(x - door.x, y - door.y + 1)
        for (const { archetypeId, door } of map.plots) if (archetypeId !== 'workshop') expect(far(shop.door)).toBeLessThanOrEqual(far(door) - (archetypeId === 'plaza' ? 3 : 0) + 1e-9)
      })
      expect(free).toBeGreaterThan(theirs * 4)
    }
  })

  it('takes less land from them with every talk', () => {
    const theirs = [0, 1, 2].map(gone => { const { map, country } = around(setting, SEEDS[2], id => id === 'home' ? { gone, all: 3 } : undefined); let sum = 0; each(country, (x, y) => { if (away(map, x, y) > 0 && held(country, x, y)) sum += 1 }); return sum })
    expect(theirs[1]).toBeLessThanOrEqual(theirs[0])
    expect(theirs[2]).toBeLessThanOrEqual(theirs[1])
  })

  it('goes on with whatever leaves the village', () => {
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed)
      // The road by which everybody comes.
      const { x, y } = map.arrival
      if (y === map.height - 1) {
        const below = Array.from({ length: 7 }, (_, nth) => ground(country, x - 3 + nth, y + 1))
        expect(below.some(here => ['path', 'stairs', 'dock', 'sand', 'water'].includes(here)), `seed ${seed}`).toBe(true)
      }
      if (setting === 'harbor') for (let column = 0; column < map.width; column += 1) expect(ground(country, column, map.height + 6)).toBe('water')
      if (setting === 'island-ferry') each(country, (column, row) => { if (away(map, column, row) > 16) expect(ground(country, column, row)).toBe('water') })
    }
  })

  it('has whole fields on dry, free land, and none right beside a house', () => {
    const crops: readonly Ground[] = ['wheat', 'greens', 'furrows']
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed)
      each(country, (x, y) => { if (crops.includes(ground(country, x, y))) expect(away(map, x, y)).toBeGreaterThanOrEqual(2) })
    }
  })

  it('is the same every time', () => { expect(around(setting, 71)).toEqual(around(setting, 71)) })
})

describe('the country around a clearing where there is something to see', () => {
  /** Somebody waits there at each of three places, and so many of them are free. */
  const camp = (free: number, seed = 21) => {
    const slots = ['a', 'b', 'c'].map((slotId, nth) => ({ slotId, archetypeId: 'camp', tier: nth < free ? 1 : 0, ...(nth < free ? {} : { thorns: { gone: 0, all: 3 } }) }))
    const wild = layWild({ seed, kind: 'temperate', high: 0.1, sea: { dx: 0.4, dy: -1, near: 0.3 }, river: 0, west: false, sight: { wide: 16, deep: 9 }, slots }), { tiles, thickets } = overgrow(wild.map, seed, wild.posts)
    return { wild, map: wild.map, country: layOutskirts(wild.map, tiles, seed, thickets, wild.beyond) }
  }
  it('goes on as it is where nobody goes, water and all', () => {
    const { map, country, wild } = camp(3)
    let water = 0
    each(country, (x, y) => { if (away(map, x, y) > 1 && ground(country, x, y) === 'water') water += 1; if (away(map, x, y) > 1 && !['path', 'dock', 'stairs'].includes(ground(country, x, y))) expect(ground(country, x, y)).toBe(wild.beyond.ground(x, y)) })
    expect(water).toBeGreaterThan(200)
    expect(country.thickets).toEqual([])
    expect(country.held.some(Boolean)).toBe(false)
  })
  it('is free in a ring around everybody there, without any corners, and farther out the more of them are', () => {
    const rings = [0, 1, 2].map(free => {
      const { country, wild } = camp(free), { clearing } = wild.beyond
      const reach = Array.from({ length: 24 }, (_, nth) => { const turn = nth / 24 * Math.PI * 2; let far = 0; while (far < 44 && !held(country, Math.round(clearing.x + Math.cos(turn) * far * clearing.wide / clearing.deep), Math.round(clearing.y + Math.sin(turn) * far))) far += 1; return far })
      return reach.reduce((sum, far) => sum + far, 0) / reach.length
    })
    expect(rings[0]).toBeGreaterThan(3)
    expect(rings[1]).toBeGreaterThan(rings[0]); expect(rings[2]).toBeGreaterThan(rings[1])
  })
})
