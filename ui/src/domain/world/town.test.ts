import { describe, expect, it } from 'vitest'
import { layouts, planAt, walkableFrom } from '../../../tests/fixtures/town'
import {
  INDEXICAL_PROP_KINDS,
  TILE,
  TOWN_SETTINGS,
  canStand,
  groundAt,
  layTown,
  type IndexicalPropSpec,
  type Placed,
  type TownSetting,
} from './town'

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

describe('all 8 spatial archetypes across 48 pilot seeds', () => {
  const PILOT_SEEDS = Array.from({ length: 48 }, (_, index) => index * 1997 + 17)
  const layoutFor = (setting: TownSetting) =>
    layouts.find(([, template]) => template.setting === setting)?.[1] ?? layouts[0][1]

  const SAMPLE_INDEXICAL_PROPS: readonly IndexicalPropSpec[] = [
    { kind: 'kiln_pottery', slotAffinity: 'workshop', label: 'Clay kiln', localLabel: 'Horno de barro', factId: 'fact-craft' },
    { kind: 'spice_stall', slotAffinity: 'plaza', label: 'Spice stall', localLabel: 'Puesto de especias', factId: 'fact-market' },
    { kind: 'coffee_rack', slotAffinity: 'cafe', label: 'Coffee rack', localLabel: 'Secadero', factId: 'fact-drink' },
    { kind: 'milestone', slotAffinity: 'bridge', label: 'Road milestone', localLabel: 'Hito', factId: 'fact-road' },
    { kind: 'ferry_sign', slotAffinity: 'shore', label: 'Ferry sign', localLabel: 'Muelle', factId: 'fact-shore' },
    { kind: 'stone_plaque', slotAffinity: 'landmark', label: 'Stone plaque', localLabel: 'Placa', factId: 'fact-landmark' },
  ]

  it('declares all 8 town settings and 12 indexical prop kinds', () => {
    expect(TOWN_SETTINGS).toEqual([
      'crossroads', 'harbor', 'hillside', 'river-crossing',
      'plaza-cathedral', 'desert-oasis', 'mountain-pass', 'island-ferry',
    ])
    expect(INDEXICAL_PROP_KINDS).toHaveLength(12)
  })

  describe.each(TOWN_SETTINGS)('archetype %s', (setting: TownSetting) => {
    const layout = layoutFor(setting)

    it('maintains 100% BFS reachability from arrival to plaza and every building stop across 48 seeds', () => {
      for (const seed of PILOT_SEEDS) {
        for (const tier of [1, 3]) {
          const base = planAt(layout, seed, tier)
          const map = layTown({ ...base, setting })
          expect(canStand(map, map.arrival.x, map.arrival.y), `${setting} arrival blocked, seed ${seed}`).toBe(true)
          const open = walkableFrom(map)
          const plazaStep = { x: map.plaza.x, y: map.plaza.y + 2 }
          expect(open(plazaStep), `${setting} plaza unreachable, tier ${tier}, seed ${seed}`).toBe(true)
          for (const plot of map.plots) {
            expect(open(plot.stop), `${setting} ${plot.slotId} stop unreachable, tier ${tier}, seed ${seed}`).toBe(true)
          }
        }
      }
    })

    it('places indexical props with zero door/stop occlusion and 100% BFS reachability across 48 seeds', () => {
      for (const seed of PILOT_SEEDS) {
        const base = planAt(layout, seed, 2)
        const map = layTown({ ...base, setting, indexicalProps: SAMPLE_INDEXICAL_PROPS })
        const placed = map.indexicalProps ?? []
        expect(placed.length, `${setting} seed ${seed}`).toBe(SAMPLE_INDEXICAL_PROPS.length)

        const open = walkableFrom(map)
        expect(open({ x: map.plaza.x, y: map.plaza.y + 2 }), `${setting} plaza unreachable with props, seed ${seed}`).toBe(true)
        for (const plot of map.plots) {
          expect(open(plot.stop), `${setting} ${plot.slotId} unreachable with props, seed ${seed}`).toBe(true)
        }

        const seenTiles = new Set<string>()
        for (const prop of placed) {
          const key = `${prop.tile.x},${prop.tile.y}`
          expect(seenTiles.has(key), `duplicate prop tile ${key}`).toBe(false)
          seenTiles.add(key)

          expect(prop.tile).not.toEqual(map.arrival)
          expect(prop.tile).not.toEqual(map.plaza)
          for (const plot of map.plots) {
            expect(Math.hypot(prop.tile.x - plot.door.x, prop.tile.y - plot.door.y), `${prop.kind} occludes ${plot.slotId} door`).toBeGreaterThanOrEqual(1.5)
            expect(Math.hypot(prop.tile.x - plot.stop.x, prop.tile.y - plot.stop.y), `${prop.kind} occludes ${plot.slotId} stop`).toBeGreaterThanOrEqual(1.5)
            expect(prop.tile.x === plot.door.x && prop.tile.y === plot.door.y + 1, `${prop.kind} in front of ${plot.slotId} door`).toBe(false)
          }

          const adjacentReachable = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .some(([dx, dy]) => open({ x: prop.tile.x + dx, y: prop.tile.y + dy }))
          expect(adjacentReachable, `${setting} ${prop.kind} has no walkable neighbor, seed ${seed}`).toBe(true)
        }

        // Deterministic layout for the same plan.
        expect(layTown({ ...base, setting, indexicalProps: SAMPLE_INDEXICAL_PROPS }).indexicalProps).toEqual(placed)
      }
    })
  })

  it('shapes distinct spatial features for each of the 5 new archetypes', () => {
    const base = planAt(layouts[0][1], 42, 2)

    const river = layTown({ ...base, setting: 'river-crossing' })
    expect(river.ground).toContain('water')
    expect(river.ground).toContain('dock')
    expect(walkableFrom(river)({ x: river.plaza.x, y: river.plaza.y + 2 })).toBe(true)

    const cathedral = layTown({ ...base, setting: 'plaza-cathedral', grand: [{ wide: 7, high: 6, share: 1 }] })
    expect(groundAt(cathedral, cathedral.plaza.x - 6, cathedral.plaza.y - 3)).toBe('plaza')
    expect(groundAt(cathedral, cathedral.plaza.x + 6, cathedral.plaza.y + 3)).toBe('plaza')
    const sightlineTrees = cathedral.props.filter(prop => prop.kind === 'tree').map(inTiles)
      .filter(tree => Math.abs(tree.x - cathedral.plaza.x) < 4 && tree.y < cathedral.plaza.y)
    expect(sightlineTrees).toEqual([])

    const oasis = layTown({ ...base, setting: 'desert-oasis' })
    expect(oasis.ground).toContain('water')
    expect(oasis.ground).toContain('sand')
    expect(oasis.ground).toContain('grass')
    expect(groundAt(oasis, 0, 0)).toBe('sand')
    expect(groundAt(oasis, 20, 11)).toBe('water')

    const pass = layTown({ ...base, setting: 'mountain-pass' })
    expect(pass.ground).toContain('cliff')
    expect(pass.ground).toContain('stairs')
    // Both northern and southern cliff bands exist.
    const cliffRows = new Set<number>()
    for (let y = 0; y < pass.height; y += 1) for (let x = 0; x < pass.width; x += 1)
      if (groundAt(pass, x, y) === 'cliff') cliffRows.add(y)
    expect([...cliffRows].some(y => y >= 8 && y <= 12)).toBe(true)
    expect([...cliffRows].some(y => y >= 24 && y <= 27)).toBe(true)

    const island = layTown({ ...base, setting: 'island-ferry' })
    expect(groundAt(island, 0, 15)).toBe('water')
    expect(groundAt(island, island.width - 1, 15)).toBe('water')
    expect(groundAt(island, 5, island.height - 1)).toBe('water')
    expect(groundAt(island, island.arrival.x, island.arrival.y)).toBe('dock')
  })
})
