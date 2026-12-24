import { describe, expect, it } from 'vitest'
import { layouts, planAt, walkableFrom } from '../../../tests/fixtures/town'
import { TILE, canStand, groundAt, layTown, type Placed } from './town'

const inTiles = (prop: Placed) => ({ x: prop.x / TILE, y: prop.y / TILE })

describe.each(layouts)('a village laid out as %s', (_, layout) => {
  // Villages take their seed from their own id, so any number may come up.
  const seeds = Array.from({ length: 40 }, (_, index) => index * 2477 + 3)

  it('can be walked to every door and notice board, however far it has been built', () => {
    for (const seed of seeds) for (const tier of [0, 1, 2, 3]) {
      const map = layTown(planAt(layout, seed, tier))
      const open = walkableFrom(map)
      for (const plot of map.plots) expect(open(plot.stop), `${plot.slotId}, tier ${tier}, seed ${seed}`).toBe(true)
    }
  })

  it('keeps everybody out of the water and off the cliffs', () => {
    for (const seed of seeds.slice(0, 12)) {
      const map = layTown(planAt(layout, seed, 2))
      for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1)
        if (canStand(map, x, y)) expect(['water', 'cliff']).not.toContain(groundAt(map, x, y))
    }
  })

  it('cuts piers and bridges square, however the water steps beside them', () => {
    for (const seed of seeds) {
      const map = layTown(planAt(layout, seed, 1))
      expect(map.ground, `seed ${seed}`).toContain('dock')
      for (let y = 1; y < map.height; y += 1) for (let x = 1; x < map.width; x += 1) {
        const corner = [groundAt(map, x - 1, y - 1), groundAt(map, x, y - 1), groundAt(map, x - 1, y), groundAt(map, x, y)]
        expect(corner.filter(ground => ground === 'dock').length === 3 && corner.includes('path'), `seed ${seed}, at ${x},${y}`).toBe(false)
      }
    }
  })

  it('grows back the same every time', () => {
    const plan = planAt(layout, 71, 1)
    expect(layTown(plan)).toEqual(layTown(plan))
  })

  it('leaves everything that grows wild where it is when a place is improved', () => {
    for (const seed of seeds.slice(0, 12)) {
      const wild = (tier: number) => layTown(planAt(layout, seed, tier)).props.filter(prop => prop.slotId === null)
      const now = wild(1)
      for (const tier of [0, 2, 3]) expect(wild(tier), `tier ${tier}, seed ${seed}`).toEqual(now)
    }
  })

  it('leaves the notice board where it is when the neighbours build', () => {
    for (const seed of seeds.slice(0, 12)) {
      const board = (neighbours: number) => {
        const plan = planAt(layout, seed, neighbours)
        return layTown({ ...plan, slots: plan.slots.map(slot => slot.archetypeId === 'plaza' ? { ...slot, tier: 3 } : slot) }).props.find(prop => prop.kind === 'board')
      }
      for (const neighbours of [1, 2, 3]) expect(board(neighbours)).toEqual(board(0))
    }
  })

  it('never hides the notice board behind the pavilion', () => {
    for (const seed of seeds) {
      const map = layTown(planAt(layout, seed, 3))
      const board = inTiles(map.props.find(prop => prop.kind === 'board')!)
      const behind = board.y < map.plaza.y - 1.6 && Math.abs(board.x - map.plaza.x - 0.5) < 4.5
      expect(behind, `seed ${seed}`).toBe(false)
    }
  })

  it('puts nothing of one place inside the walls of another', () => {
    for (const seed of seeds.slice(0, 12)) for (const tier of [1, 2, 3]) {
      const map = layTown(planAt(layout, seed, tier))
      const houses = map.plots.filter(plot => plot.archetypeId !== 'plaza' && plot.archetypeId !== 'garden')
      for (const prop of map.props) for (const { slotId, door } of houses) {
        const { x, y } = inTiles(prop)
        expect(prop.slotId !== slotId && Math.abs(x - door.x - 0.5) < 4.5 && y > door.y - 3 && y < door.y, `${prop.kind} at ${x},${y} in ${slotId}, tier ${tier}, seed ${seed}`).toBe(false)
      }
    }
  })

  it('sets the café tables close by, and only ever adds to them', () => {
    for (const seed of seeds.slice(0, 12)) {
      const tables = (tier: number) => {
        const map = layTown(planAt(layout, seed, tier))
        const { door } = map.plots.find(plot => plot.archetypeId === 'cafe')!
        const all = map.props.filter(prop => prop.kind === 'table')
        for (const { x, y } of all.map(inTiles)) expect(Math.hypot(x - door.x, y - door.y), `seed ${seed}`).toBeLessThan(7)
        return all
      }
      const [some, more] = [tables(2), tables(3)]
      expect(some.length, `seed ${seed}`).toBeGreaterThan(0)
      expect(more.slice(0, some.length)).toEqual(some)
      expect(more.length).toBeGreaterThan(some.length)
    }
  })

  it('never leaves fence posts standing without their fence', () => {
    for (const seed of seeds.slice(0, 12)) {
      const map = layTown(planAt(layout, seed, 1))
      const home = map.plots.find(plot => plot.archetypeId === 'home')!
      const own = map.props.filter(prop => prop.slotId === home.slotId)
      const rails = own.filter(prop => prop.kind === 'fence')
      for (const post of own.filter(prop => prop.kind === 'post')) expect(rails.some(rail => Math.abs(rail.x - post.x) < TILE), `seed ${seed}`).toBe(true)
    }
  })

  it('never plants a tree in front of a door or on the way in', () => {
    for (const seed of seeds.slice(0, 12)) {
      const map = layTown(planAt(layout, seed, 2))
      const trees = map.props.filter(prop => prop.kind === 'tree').map(inTiles)
      for (const plot of map.plots) expect(trees.filter(tree => Math.abs(tree.x - plot.door.x) < 3 && tree.y > plot.door.y - 1 && tree.y < plot.door.y + 4), `${plot.slotId}, seed ${seed}`).toEqual([])
    }
  })
})

it('will not lay out a village without a square to meet in', () => {
  expect(() => layTown({ setting: 'harbor', seed: 1, slots: [{ slotId: 'shop', archetypeId: 'shop', x: 0.3, y: 0.4, tier: 1 }] })).toThrow('Every village needs a plaza.')
})
