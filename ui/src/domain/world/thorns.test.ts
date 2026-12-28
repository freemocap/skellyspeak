import { describe, expect, it, vi } from 'vitest'
import { layouts, walkableFrom } from '../../../tests/fixtures/town'
import { TILE, canStand, groundAt, layTown, type TownPlan } from './town'
import { overgrow } from './thorns'
import { postFor } from './post'

// Some of these grow hundreds of villages, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

type Layout = (typeof layouts)[number][1]

/** A village with only these places open, and this many patches of brambles gone from others. */
const plan = (layout: Layout, seed: number, open: readonly string[], gone: Record<string, number> = {}): TownPlan => ({
  setting: layout.setting, seed,
  slots: layout.layout_slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, x: slot.x, y: slot.y, tier: 1, ...open.includes(slot.archetype_id) ? {} : { thorns: { gone: gone[slot.archetype_id] ?? 0, all: ALL_OF } } })),
})
const ALL_OF = 3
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

  it('leave everybody who lives there a way to every open place', () => {
    for (const seed of seeds) for (const open of [ASLEEP, AWAKE, [...AWAKE, 'cafe'], [...AWAKE, 'garden', 'workshop']]) {
      const { map } = grown(seed, open)
      const reach = walkableFrom(map)
      for (const plot of map.plots) if (!plot.thorns) expect(reach(plot.stop), `${plot.slotId}, open: ${open.join()}, seed ${seed}`).toBe(true)
    }
  })

  it('are never in the way of a skeleton, who can walk up to anybody at any time', () => {
    for (const seed of seeds) for (const open of [ASLEEP, AWAKE]) {
      const { laid, roam, stuck } = grown(seed, open)
      expect(roam.blocked).toEqual(laid.blocked)
      const reach = walkableFrom(roam)
      for (const { slotId, stop, thorns } of roam.plots) {
        expect(reach(stop), `${slotId}, open: ${open.join()}, seed ${seed}`).toBe(true)
        const person = stuck.get(slotId)
        if (thorns && person) expect(Math.hypot(stop.x - person.x, stop.y - person.y), `${slotId}, open: ${open.join()}, seed ${seed}`).toBeLessThan(3.5)
      }
    }
  })

  it('keep everybody else out of every closed place', () => {
    for (const seed of seeds.slice(0, 12)) for (const open of [ASLEEP, AWAKE]) {
      const { map, tiles } = grown(seed, open)
      for (const { door, thorns, slotId } of map.plots) if (thorns) expect(canStand(map, door.x, door.y), `${slotId}, seed ${seed}`).toBe(false)
      tiles.forEach((has, index) => { if (has) expect(map.blocked[index]).toBe(1) })
    }
  })

  it('stand only on land of their own', () => {
    for (const seed of seeds.slice(0, 12)) for (const open of [ASLEEP, AWAKE]) {
      const { map, tiles, thickets } = grown(seed, open)
      // Enough of them to be in the brambles, and few enough to see each one.
      expect(thickets.length).toBeGreaterThan(open === ASLEEP ? 60 : 20)
      expect(thickets.length).toBeLessThan(180)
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
        expect(before.size - thickets.length, said).toBeGreaterThan(0)
      })
    }
  })

  it('hold on to whoever is stuck until the very last patch', () => {
    for (const seed of seeds.slice(0, 20)) for (const [open, place] of [[ASLEEP, 'plaza'], [AWAKE, 'cafe'], [AWAKE, 'workshop'], [AWAKE, 'garden']] as const) for (let gone = 0; gone < ALL_OF; gone += 1) {
      const { map, stuck, tiles } = grown(seed, open, { [place]: gone })
      const person = stuck.get(map.plots.find(({ archetypeId }) => archetypeId === place)!.slotId)!
      expect(tiles[person.y * map.width + person.x], `${place}, ${gone} gone, seed ${seed}`).toBe(1)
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
    const { laid, map, roam, thickets, tiles } = grown(71, ALL)
    expect(thickets).toEqual([])
    expect(map).toEqual(laid)
    expect(roam).toEqual(laid)
    expect(tiles.includes(1)).toBe(false)
  })

  it('send whoever walks in to the welcome center first, and to the square later', () => {
    const asleep = grown(71, ASLEEP)
    expect(asleep.entry).toEqual(asleep.map.plots.find(plot => plot.archetypeId === 'welcome')!.stop)
    const awake = grown(71, AWAKE)
    expect(awake.entry).toEqual({ x: awake.map.plaza.x, y: awake.map.plaza.y + 3 })
  })

  it('visibly overgrow the town square itself when the plaza is closed', () => {
    for (const seed of seeds.slice(0, 12)) {
      const { map, thickets } = grown(seed, ASLEEP)
      const onPlaza = thickets.filter(({ x, y }) => {
        const [tx, ty] = [Math.max(0, Math.min(map.width - 1, Math.floor(x / TILE))), Math.max(0, Math.min(map.height - 1, Math.floor((y - 1) / TILE)))]
        return groundAt(map, tx, ty) === 'plaza'
      })
      expect(onPlaza.length, `seed ${seed} plaza brambles`).toBeGreaterThanOrEqual(4)
      expect(onPlaza.some(({ kind }) => kind === 'low'), `seed ${seed} needs visible thorny mounds on the square`).toBe(true)
    }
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
