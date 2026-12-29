import { describe, expect, it } from 'vitest'
import { layouts, planAt } from '../../../tests/fixtures/town'
import { ASKED, COUNTRY, asOnMap, layOutskirts, type Around, type Country, type LandAround } from './outskirts'
import { overgrow } from './thorns'
import { TOWN_SETTINGS, groundAt, layTown, type Ground, type Patches, type TownMap, type TownSetting } from './town'
import { KINDS, type Kind } from './land'
import { layWild } from './wild'

const SEEDS = [3, 2480, 14865, 52021]
/** The country around a village where all or some of the places are still closed, and what the map has there. */
function around(setting: TownSetting, seed: number, closed: (archetypeId: string) => Patches | undefined = () => undefined, onMap: Around = {}): { map: TownMap; country: Country } {
  const [, layout] = layouts[seed % layouts.length], plan = planAt(layout, seed, 2)
  const map = layTown({ ...plan, setting, variant: seed % 8, slots: plan.slots.map(slot => ({ ...slot, thorns: closed(slot.archetypeId) })) }), { tiles, thickets } = overgrow(map, seed)
  return { map, country: layOutskirts(map, tiles, seed, thickets, onMap) }
}
/** Nobody but whoever welcomes the learner has been freed yet. */
const begun = (id: string) => id === 'welcome' ? undefined : { gone: 0, all: 3 }
/** Free land on the map as far as the brambles are, from `side` tiles right of the middle of the village on. */
const freeFrom = (side: number) => Array.from({ length: (COUNTRY.width / ASKED + 1) * (COUNTRY.height / ASKED + 1) }, (_, n) => Math.max(-15, Math.min(15, n % (COUNTRY.width / ASKED + 1) * ASKED - COUNTRY.width / 2 - side)))
const CLOSED = freeFrom(1000)
/** In rows of tiles, how far a tile is from the middle of the village: it is wider than high, and so is everything around it. */
const rows = (map: TownMap, x: number, y: number) => Math.hypot((x + 0.5 - map.width / 2) * 0.75, y + 0.5 - map.height / 2)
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

  it('has them all around as long as nobody there has spoken yet, in one patch that has no corners and that a road leads into', () => {
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed, begun), { x, y } = map.arrival
      let [close, theirs] = [0, 0]
      each(country, (column, row) => {
        const far = rows(map, column, row)
        if (far > 33) expect(held(country, column, row), `seed ${seed}, at ${column},${row}`).toBe(false)
        if (away(map, column, row) === 1) { close += 1; if (held(country, column, row)) theirs += 1 }
      })
      expect(theirs, `seed ${seed}`).toBeGreaterThan(close * 0.6)
      // An island has little land for them.
      expect(country.thickets.length).toBeGreaterThan(setting === 'island-ferry' ? 60 : 100)
      // A square around the village would be nearly half as far away again at its corners.
      const reach = Array.from({ length: 48 }, (_, nth) => { const turn = nth / 48 * Math.PI * 2; let last = 0; for (let far = 15; far < 40; far += 0.5) if (held(country, Math.round(map.width / 2 - 0.5 + Math.cos(turn) * far / 0.75), Math.round(map.height / 2 - 0.5 + Math.sin(turn) * far))) last = far; return last }).filter(far => far > 21)
      expect(reach.length, `seed ${seed}`).toBeGreaterThan(20)
      expect(Math.max(...reach) / Math.min(...reach), `seed ${seed}`).toBeLessThan(1.45)
      if (setting !== 'island-ferry' && y === map.height - 1 && !held(country, x, y)) for (let row = map.height; row < map.height + 12; row += 1) expect(Array.from({ length: 21 }, (_, nth) => nth + x - 10).some(column => ['path', 'stairs', 'dock'].includes(ground(country, column, row)) && !held(country, column, row)), `seed ${seed}, row ${row}`).toBe(true)
    }
  })

  it('is theirs wherever the map says so, but for some room around the village', () => {
    const { map, country } = around(setting, SEEDS[1], undefined, { free: CLOSED })
    each(country, (x, y) => {
      if (away(map, x, y) === 0) expect(held(country, x, y)).toBe(false)
      if (rows(map, x, y) > 30) expect(held(country, x, y), `at ${x},${y}`).toBe(true)
    })
    if (setting !== 'island-ferry') expect(country.thickets.length).toBeGreaterThan(100)
  })

  it('goes over into their land where the edge of free land runs through it', () => {
    const { map, country } = around(setting, SEEDS[2], undefined, { free: freeFrom(-28) }), middle = map.width / 2
    each(country, (x, y) => {
      if (x - middle > -26) expect(held(country, x, y), `at ${x},${y}`).toBe(false)
      if (x - middle < -42) expect(held(country, x, y), `at ${x},${y}`).toBe(true)
    })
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
        expect(rows(map, x, y), `seed ${seed}, at ${x},${y}`).toBeLessThan(33)
        // Nobody else is much nearer to it than whoever is still closed in.
        const far = (door: { x: number; y: number }) => Math.hypot(x - door.x, y - door.y + 1)
        for (const { archetypeId, door } of map.plots) if (archetypeId !== 'workshop') expect(far(shop.door)).toBeLessThanOrEqual(far(door) - (archetypeId === 'plaza' ? 3 : 0) + 6.4)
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

describe('what the country around a village has from the map', () => {
  const village = { width: 40, height: 30 }
  it('is nothing in the village, and everything where its picture goes over into the map', () => {
    for (const seed of SEEDS) for (let y = -25; y < 55; y += 1) for (let x = -35; x < 75; x += 1) {
      const much = asOnMap(x, y, village, seed), far = rows({ ...village } as TownMap, x, y)
      if (Math.abs(x - 19.5) < 18 && Math.abs(y - 14.5) < 10) expect(much, `at ${x},${y}`).toBe(0)
      if (far > 28.6) expect(much, `at ${x},${y}`).toBe(1)
    }
  })
  it('comes sooner in one place and later in another, so that no line can be seen', () => {
    const turns = Array.from({ length: 40 }, (_, nth) => { const turn = nth / 40 * Math.PI * 2; let far = 17; while (asOnMap(19.5 + Math.cos(turn) * far / 0.75, 14.5 + Math.sin(turn) * far, village, 21) < 0.5) far += 0.25; return far })
    expect(Math.max(...turns) - Math.min(...turns)).toBeGreaterThan(2.5)
  })

  const growth = (kind: Kind) => {
    const country = around('crossroads', SEEDS[0], undefined, { kind }).country, counts = { tree: 0, field: 0 }
    each(country, (x, y) => { if (['wheat', 'greens', 'furrows'].includes(ground(country, x, y))) counts.field += 1 })
    for (const { kind: what, x, y } of country.map.props) if (what === 'tree' && Math.hypot((x / 16 - 20) * 0.75, y / 16 - 15) > 28) counts.tree += 1
    return counts
  }
  it('has as many trees far out as there are on the map, and fields only where people have any', () => {
    expect(growth('savanna').tree).toBeLessThan(growth('temperate').tree * 0.6)
    expect(growth('taiga').tree).toBeGreaterThan(growth('temperate').tree)
    expect(growth('temperate').field).toBeGreaterThan(50)
    expect(growth('rock').field + growth('ice').field + growth('desert').field).toBe(0)
  })
  it('is only as much of a desert around an oasis as there is one on the map', () => {
    const sand = (kind: Kind) => { const { country } = around('desert-oasis', SEEDS[0], undefined, { kind }); let much = 0; each(country, (x, y) => { if (rows(country.map, x + country.left, y + country.top) > 30 && ground(country, x, y) === 'sand') much += 1 }); return much }
    expect(sand('desert')).toBeGreaterThan(1500)
    expect(sand('steppe')).toBe(0)
  })
})

/** A map that has the same everywhere: so far from any shore, or whatever a spot says by how far it is from the middle. */
const mapOf = (shore: (x: number, y: number) => number, river: (x: number, y: number) => number = () => -36, kind: Kind = 'temperate'): LandAround => {
  const each = (of: (x: number, y: number) => number) => Float32Array.from({ length: COUNTRY.width * COUNTRY.height }, (_, n) => of(n % COUNTRY.width + 0.5 - COUNTRY.width / 2, Math.floor(n / COUNTRY.width) + 0.5 - COUNTRY.height / 2))
  return { kinds: new Uint8Array(COUNTRY.width * COUNTRY.height).fill(KINDS.indexOf(kind)), shore: each(shore), swell: each(() => 0), river: each(river) }
}
const WET: readonly Ground[] = ['water', 'dock']
/** Where the picture of a village begins to go over into the map, and all the way out from there. */
const atRim = (map: TownMap, x: number, y: number) => rows(map, x, y) > 28.6 && away(map, x, y) > 13
describe.each(TOWN_SETTINGS)('the coast around a village that is a %s', setting => {
  it('is all around it where the map has only sea, and none is where that has only land', () => {
    for (const seed of SEEDS) for (const [land, sea] of [[mapOf(() => -36), true], [mapOf(() => 36), false]] as const) {
      const { map, country } = around(setting, seed, undefined, { kind: 'temperate', land }), wrong: string[] = []
      each(country, (x, y) => {
        if (atRim(map, x, y) && WET.includes(ground(country, x, y)) !== sea) wrong.push(`${x},${y}`)
        // The village itself is what it was.
        if (away(map, x, y) === 0 && ground(country, x, y) !== groundAt(map, x, y)) wrong.push(`${x},${y} in the village`)
      })
      expect(wrong, `seed ${seed}`).toEqual([])
    }
  })
  it('begins where the one in the village ends', () => {
    for (const seed of SEEDS) for (const land of [mapOf(() => -36), mapOf(() => 36), mapOf(x => x)]) {
      const { map, country } = around(setting, seed, undefined, { kind: 'temperate', land }), bare = around(setting, seed, undefined, { kind: 'temperate' }).country
      let [same, all] = [0, 0]
      each(country, (x, y) => { if (away(map, x, y) !== 1) return; all += 1; if (WET.includes(ground(country, x, y)) === WET.includes(ground(bare, x, y))) same += 1 })
      expect(same / all, `seed ${seed}`).toBeGreaterThan(0.96)
    }
  })
  it('has a beach, and nobody has a field or a tree in the water', () => {
    const { map, country } = around(setting, SEEDS[0], undefined, { kind: 'temperate', land: mapOf((x, y) => 40 - Math.hypot(x, y)) })
    let [shore, sand] = [0, 0]
    each(country, (x, y) => {
      if (ground(country, x, y) !== 'water' || rows(country.map, x + country.left, y + country.top) < 26) return
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([i, j]) => i >= -country.left && j >= -country.top && i < country.map.width - country.left && j < country.map.height - country.top).map(([i, j]) => ground(country, i, j)).filter(here => !WET.includes(here))
      if (beside.length > 0) { shore += 1; sand += Number(beside.some(here => ['sand', 'cliff', 'stairs', 'path'].includes(here))) }
    })
    expect(shore).toBeGreaterThan(30)
    expect(sand / shore).toBeGreaterThan(0.9)
    for (const { kind, x, y } of country.map.props) if (kind !== 'reeds' && away(map, Math.floor(x / 16), Math.floor((y - 1) / 16)) > 1) expect(WET.includes(ground(country, Math.floor(x / 16), Math.floor((y - 1) / 16))), `${kind} at ${x},${y}`).toBe(false)
  })
  it('leaves a village its own river only as long as nobody can see that the map has none', () => {
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed, undefined, { kind: 'temperate', land: mapOf(() => 36) })
      const wet: string[] = []
      each(country, (x, y) => { if (atRim(map, x, y) && WET.includes(ground(country, x, y))) wet.push(`${x},${y}`) })
      expect(wet, `seed ${seed}`).toEqual([])
    }
  })
  it('has the rivers of the map, up to where the village begins', () => {
    for (const seed of SEEDS) {
      const { map, country } = around(setting, seed, undefined, { kind: 'temperate', land: mapOf(() => 36, (x, y) => y < 0 ? 2.4 - Math.abs(x) : -36) }), at = Math.floor(map.width / 2)
      for (let y = -country.top; atRim(map, at, y); y += 1) for (const x of [at - 1, at, at + 1]) expect([...WET, 'cliff', 'stairs'].includes(ground(country, x, y)), `seed ${seed}, at ${x},${y}`).toBe(true)
      const wide = (y: number) => { let sum = 0; for (let x = at - 6; x <= at + 6; x += 1) if (WET.includes(ground(country, x, y))) sum += 1; return sum }
      if (!['river-crossing', 'canal-town', 'waterfront'].includes(setting)) expect(wide(-1)).toBeLessThan(Math.max(...[0, 2, 4].map(nth => wide(nth - country.top))))
    }
  })
  it('says how far out at sea a tile is, for its color', () => {
    const { country } = around(setting, SEEDS[0], undefined, { kind: 'temperate', land: mapOf(x => -x) }), { out } = country.onMap!.sea!
    const at = (x: number) => out[COUNTRY.width * 2 + x]
    expect(at(2)).toBe(0)
    expect(at(COUNTRY.width - 1)).toBeCloseTo(COUNTRY.width / 2 - 0.5, 0)
    expect(at(COUNTRY.width - 1)).toBeGreaterThan(at(COUNTRY.width - 12))
  })
})

describe('the country around a clearing where there is something to see', () => {
  /** Somebody waits there at each of three places, and so many of them are free. */
  const camp = (free: number, seed = 21, onMap: Around = {}) => {
    const slots = ['a', 'b', 'c'].map((slotId, nth) => ({ slotId, archetypeId: 'camp', tier: nth < free ? 1 : 0, ...(nth < free ? {} : { thorns: { gone: 0, all: 3 } }) }))
    const wild = layWild({ seed, kind: 'temperate', high: 0.1, sea: { dx: 0.4, dy: -1, near: 0.3 }, river: 0, west: false, sight: { wide: 16, deep: 9 }, slots }), { tiles, thickets } = overgrow(wild.map, seed, wild.posts)
    return { wild, map: wild.map, country: layOutskirts(wild.map, tiles, seed, thickets, onMap, wild.beyond) }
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
  it('lies in the open country behind that ring, and in theirs where the map says so', () => {
    const held = ({ country }: ReturnType<typeof camp>, x: number, y: number) => country.held[(y + country.top) * country.map.width + x + country.left] === 1
    const [free, closed, cleared] = [camp(0), camp(0, 21, { free: CLOSED }), camp(3, 21, { free: CLOSED })]
    each(free.country, (x, y) => { if (rows(free.map, x, y) > 34) { expect(held(free, x, y)).toBe(false); expect(held(closed, x, y)).toBe(true) } })
    const { x, y } = cleared.map.arrival
    expect(held(cleared, x, y)).toBe(false)
    expect(cleared.country.thickets.length).toBeGreaterThan(20)
  })
})
