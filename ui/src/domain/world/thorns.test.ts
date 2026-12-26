import { describe, expect, it, vi } from 'vitest'
import { layouts, walkableFrom } from '../../../tests/fixtures/town'
import { TILE, canStand, groundAt, layTown, type TownPlan } from './town'
import { hemIn, overgrow } from './thorns'
import { postFor } from './post'

// Some of these grow hundreds of villages, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

type Layout = (typeof layouts)[number][1]

/** A village with only these places open, and this many patches of thorns gone from others. */
const plan = (layout: Layout, seed: number, open: readonly string[], gone: Record<string, number> = {}): TownPlan => ({
  setting: layout.setting, seed,
  slots: layout.layout_slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, x: slot.x, y: slot.y, tier: 1, ...open.includes(slot.archetype_id) ? {} : { thorns: { gone: gone[slot.archetype_id] ?? 0, all: ALL_OF } } })),
})
const ALL_OF = 6
const ASLEEP = ['welcome']
const AWAKE = ['welcome', 'plaza', 'shop', 'home']
const ALL = [...AWAKE, 'cafe', 'workshop', 'garden']

describe.each(layouts)('brambles over a village laid out as %s', (_, layout) => {
  const seeds = Array.from({ length: 40 }, (_, index) => index * 2477 + 3)
  const grown = (seed: number, open: readonly string[], gone: Record<string, number> = {}) => {
    const laid = layTown(plan(layout, seed, open, gone))
    const stuck = new Map(laid.plots.flatMap(plot => plot.thorns ? [[plot.slotId, postFor(laid, plot)] as const] : []))
    return { laid, stuck, ...overgrow(laid, seed, stuck) }
  }

  it('leave a way to every open place, and one up to every closed one', () => {
    for (const seed of seeds) for (const open of [ASLEEP, AWAKE, [...AWAKE, 'cafe'], [...AWAKE, 'garden', 'workshop']]) {
      const { map } = grown(seed, open)
      const reach = walkableFrom(map)
      for (const plot of map.plots) expect(reach(plot.stop), `${plot.slotId}, open: ${open.join()}, seed ${seed}`).toBe(true)
    }
  })

  it('have an edge where whoever talks over them stands right in front of them and can be seen', () => {
    for (const seed of seeds) for (const open of [ASLEEP, AWAKE]) {
      const { map, tiles, thickets } = grown(seed, open)
      for (const { stop, thorns, slotId, archetypeId } of map.plots) if (thorns && (open !== ASLEEP || archetypeId === 'plaza')) {
        const [x, y] = [stop.x * TILE + TILE / 2, stop.y * TILE + 11]
        const before = thickets.filter(one => one.kind !== 'creeper' && one.y >= y && one.y < y + (one.kind === 'high' ? 44 : 24) && Math.abs(one.x - x) < (one.kind === 'high' ? 40 : 24))
        expect(before, `${slotId}, open: ${open.join()}, seed ${seed}`).toEqual([])
        let gap = Infinity
        tiles.forEach((has, index) => { if (has) gap = Math.min(gap, Math.hypot(index % map.width - stop.x, Math.floor(index / map.width) - stop.y)) })
        expect(gap, `${slotId}, open: ${open.join()}, seed ${seed}`).toBeLessThan(3.5)
      }
    }
  })

  it('keep the learner out of every closed place', () => {
    for (const seed of seeds.slice(0, 12)) for (const open of [ASLEEP, AWAKE]) {
      const { map, tiles } = grown(seed, open)
      for (const { door, thorns, slotId } of map.plots) if (thorns) expect(canStand(map, door.x, door.y), `${slotId}, seed ${seed}`).toBe(false)
      tiles.forEach((has, index) => { if (has) expect(map.blocked[index]).toBe(1) })
    }
  })

  it('stand only on land of their own', () => {
    for (const seed of seeds.slice(0, 12)) for (const open of [ASLEEP, AWAKE]) {
      const { map, tiles, thickets } = grown(seed, open)
      expect(thickets.length).toBeGreaterThan(open === ASLEEP ? 120 : 40)
      for (const { x, y } of thickets) {
        const [tx, ty] = [Math.max(0, Math.min(map.width - 1, Math.floor(x / TILE))), Math.max(0, Math.min(map.height - 1, Math.floor((y - 1) / TILE)))]
        expect(tiles[ty * map.width + tx]).toBe(1)
        expect(['water', 'cliff']).not.toContain(groundAt(map, tx, ty))
      }
    }
  })

  it('begin to flower with the first patch that lets go', () => {
    const { thickets } = grown(71, AWAKE)
    expect(thickets.some(({ flowering }) => flowering)).toBe(true)
    expect(thickets.some(({ flowering }) => !flowering)).toBe(true)
    expect(grown(71, ASLEEP).thickets.some(({ flowering }) => flowering)).toBe(false)
    expect(grown(71, ASLEEP, { plaza: 1 }).thickets.some(({ flowering }) => flowering)).toBe(true)
  })

  it('let go of a place in patches that all can be seen to go, and never take one back', () => {
    for (const seed of seeds.slice(0, 12)) for (const [open, place] of [[ASLEEP, 'plaza'], [AWAKE, 'cafe'], [AWAKE, 'workshop'], [AWAKE, 'garden']] as const) {
      const steps = Array.from({ length: ALL_OF }, (_, gone) => grown(seed, open, { [place]: gone }))
      steps.slice(1).forEach(({ thickets }, index) => {
        const said = `${place} ${index + 1} of ${ALL_OF}, seed ${seed}`
        const before = new Set(steps[index].thickets.map(({ x, y }) => `${x} ${y}`))
        expect(thickets.length, said).toBeGreaterThan(0)
        expect(thickets.filter(({ x, y }) => !before.has(`${x} ${y}`)), said).toEqual([])
        expect(before.size - thickets.length, said).toBeGreaterThan(1)
      })
    }
  })

  it('hold on to whoever is stuck until the very last patch, while the way there gets shorter', () => {
    for (const seed of seeds.slice(0, 20)) for (const [open, place] of [[ASLEEP, 'plaza'], [AWAKE, 'cafe'], [AWAKE, 'workshop'], [AWAKE, 'garden']] as const) {
      const steps = Array.from({ length: ALL_OF }, (_, gone) => {
        const { map, stuck, tiles } = grown(seed, open, { [place]: gone })
        const plot = map.plots.find(({ archetypeId }) => archetypeId === place)!
        const person = stuck.get(plot.slotId)!
        expect(tiles[person.y * map.width + person.x], `${place}, ${gone} gone, seed ${seed}`).toBe(1)
        return Math.hypot(plot.stop.x - person.x, plot.stop.y - person.y)
      })
      expect(steps.at(-1)!, `${place}, seed ${seed}: ${steps.map(step => step.toFixed(1)).join()}`).toBeLessThanOrEqual(Math.min(5, steps[0]))
    }
  })

  it('only ever let go when another place is opened', () => {
    for (const seed of seeds.slice(0, 12)) {
      const at = (open: readonly string[]) => new Set(grown(seed, open).thickets.map(({ kind, x, y }) => `${kind} ${x} ${y}`))
      const steps = [ASLEEP, AWAKE, [...AWAKE, 'workshop'], [...AWAKE, 'workshop', 'garden']].map(at)
      steps.slice(1).forEach((later, index) => { for (const one of later) expect(steps[index].has(one), `${one}, seed ${seed}`).toBe(true) })
    }
  })

  it('are gone once everything is open, and the village is as it was laid out', () => {
    const { laid, map, thickets, tiles } = grown(71, ALL)
    expect(thickets).toEqual([])
    expect(map).toEqual(laid)
    expect(tiles.includes(1)).toBe(false)
  })

  it('send whoever walks in to the welcome center first, and to the square later', () => {
    const asleep = grown(71, ASLEEP)
    expect(asleep.entry).toEqual(asleep.map.plots.find(plot => plot.archetypeId === 'welcome')!.stop)
    const awake = grown(71, AWAKE)
    expect(awake.entry).toEqual({ x: awake.map.plaza.x, y: awake.map.plaza.y + 3 })
  })

  it('leave whoever is stuck in them in sight, and grow the same every time', () => {
    const { laid, stuck, thickets } = grown(71, ASLEEP)
    for (const post of stuck.values()) {
      const feet = { x: post.x * TILE + TILE / 2, y: post.y * TILE + 11 }
      expect(thickets.filter(({ x, y }) => Math.abs(x - feet.x) < 20 && y > feet.y && y < feet.y + 30)).toEqual([])
    }
    expect(overgrow(laid, 71, stuck)).toEqual(overgrow(laid, 71, stuck))
  })
})

describe.each(layouts)('brambles around the village somebody comes from, laid out as %s', (_, layout) => {
  const seeds = Array.from({ length: 40 }, (_, index) => index * 3121 + 7)
  const hemmed = (seed: number) => { const laid = layTown(plan(layout, seed, ALL)); return { laid, ...hemIn(laid, seed) } }

  it('leave the village free to walk about in, but for what lies by the road, and nobody a way out', () => {
    for (const seed of seeds) {
      const { map, laid, entry, edge } = hemmed(seed)
      const reach = walkableFrom({ ...map, arrival: entry })
      const cut = map.plots.filter(({ stop }) => !reach(stop))
      expect(cut.length, `seed ${seed}`).toBeLessThan(3)
      for (const { door, slotId } of cut) expect(Math.hypot(door.x - edge.x, door.y - edge.y), `${slotId}, seed ${seed}`).toBeLessThan(8)
      for (const { stop, archetypeId } of map.plots) if (['plaza', 'shop', 'home'].includes(archetypeId)) expect(reach(stop), `${archetypeId}, seed ${seed}`).toBe(true)
      expect(reach(edge), `seed ${seed}`).toBe(true)
      expect(reach(laid.arrival), `seed ${seed}`).toBe(false)
    }
  })

  it('stand high across the road, which goes on under them as far as it ever did', () => {
    for (const seed of seeds) {
      const { map, tiles, laid, edge, road, thickets } = hemmed(seed)
      expect(road.at(-1), `seed ${seed}`).toEqual(laid.arrival)
      const steps = [edge, ...road]
      steps.slice(1).forEach((step, index) => { expect(Math.max(Math.abs(step.x - steps[index].x), Math.abs(step.y - steps[index].y)), `seed ${seed}`).toBe(1); expect(canStand(laid, step.x, step.y)).toBe(true) })
      expect(road.some(({ x, y }) => tiles[y * map.width + x] === 1), `seed ${seed}`).toBe(true)
      const across = thickets.filter(({ kind, x, y }) => kind === 'high' && road.some(step => Math.hypot(step.x * TILE + 8 - x, step.y * TILE + 11 - y) < 3 * TILE))
      expect(across.length, `seed ${seed}`).toBeGreaterThan(1)
    }
  })

  it('have an edge where people can stand and be seen', () => {
    for (const seed of seeds) {
      const { map, edge, thickets } = hemmed(seed)
      const [x, y] = [edge.x * TILE + TILE / 2, edge.y * TILE + 11]
      expect(thickets.filter(one => one.kind !== 'creeper' && one.y > y - 2 && one.y < y + 24 && Math.abs(one.x - x) < 24), `seed ${seed}`).toEqual([])
      const room = [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1], [0, -1], [-1, -1], [1, -1]].filter(([dx, dy]) => canStand(map, edge.x + dx, edge.y + dy))
      expect(room.length, `seed ${seed}`).toBeGreaterThan(2)
    }
  })
})
