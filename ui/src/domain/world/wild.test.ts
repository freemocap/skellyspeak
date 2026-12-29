import { describe, expect, it, vi } from 'vitest'
import type { Kind } from './land'
import { findRoute } from './route'
import { overgrow } from './thorns'
import { layWild } from './wild'

// These lay out hundreds of towns, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const BIOMES: readonly Kind[] = [
  'jungle', 'temperate', 'taiga', 'savanna', 'steppe',
  'desert', 'tundra', 'rock', 'snowcap', 'ice',
]

describe('wilderness layout generator', () => {
  it('places every person on dry reachable land across all biomes and terrain combos', () => {
    const slots = [
      { slotId: 'camp-a', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
      { slotId: 'camp-b', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
      { slotId: 'camp-c', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
    ]
    for (const kind of BIOMES) {
      for (let i = 0; i < 20; i += 1) {
        const seed = 1000 + BIOMES.indexOf(kind) * 100 + i * 17
        const sea = i % 3 === 0 ? { dx: 1, dy: 0.4, near: 0.3 } : null
        const river = i % 4 === 0 ? 4 : 0
        const high = i % 5 === 0 ? 0.65 : 0.15
        const layout = layWild({ seed, kind, high, sea, river, west: i % 2 === 0, slots })
        const { map, posts, middle } = layout

        expect(map.blocked[middle.y * map.width + middle.x]).toBe(0)
        expect(map.ground[middle.y * map.width + middle.x]).not.toBe('water')
        expect(map.ground[middle.y * map.width + middle.x]).not.toBe('cliff')

        for (const slot of slots) {
          const post = posts.get(slot.slotId)
          expect(post).toBeDefined()
          const idx = post!.y * map.width + post!.x
          expect(map.blocked[idx]).toBe(0)
          expect(map.ground[idx]).not.toBe('water')
          expect(map.ground[idx]).not.toBe('cliff')
          const route = findRoute(
            map.width,
            map.height,
            middle,
            post!,
            (x, y) => (map.blocked[y * map.width + x] ? Infinity : 1),
          )
          expect(route).not.toBeNull()
        }
      }
    }
  })

  it('keeps ground free behind the clearing for what there is to see', () => {
    const slots = ['a', 'b'].map(slotId => ({ slotId, archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } }))
    for (const [nth, kind] of BIOMES.entries()) {
      const { map, middle, posts, sight } = layWild({ seed: 40 + nth * 9, kind, high: nth % 2 ? 0.6 : 0.1, sea: nth % 3 ? null : { dx: -0.6, dy: -1, near: 0.2 }, river: nth % 4 ? 0 : 5, west: false, sight: { wide: 11, deep: 3 }, slots })
      const at = (x: number, y: number) => y * map.width + x
      expect(sight).toEqual({ x: middle.x, y: middle.y - 4 })
      for (let x = sight!.x - 5; x <= sight!.x + 5; x += 1) for (let y = sight!.y - 2; y <= sight!.y; y += 1) {
        expect(map.blocked[at(x, y)], `${kind} ${x},${y}`).toBe(1)
        expect(['grass', 'sand']).toContain(map.ground[at(x, y)])
      }
      for (const post of posts.values()) expect(map.blocked[at(post.x, post.y)]).toBe(0)
      // Nothing stands in front of it that would hide it.
      expect(map.props.filter(({ kind: what, x, y }) => what === 'tree' && Math.abs(x / 16 - sight!.x) < 6 && y / 16 > sight!.y - 4 && y / 16 < sight!.y + 2)).toEqual([])
    }
  })

  it('is deterministic for the same seed and terrain inputs', () => {
    const ask = {
      seed: 4242,
      kind: 'jungle' as Kind,
      high: 0.2,
      sea: { dx: 0.6, dy: 0.8, near: 0.2 },
      river: 3,
      west: true,
      slots: [{ slotId: 'camp-a', archetypeId: 'camp', tier: 0 }],
    }
    const a = layWild(ask)
    const b = layWild(ask)
    expect(a.middle).toEqual(b.middle)
    expect([...a.posts.entries()]).toEqual([...b.posts.entries()])
    expect(a.map.props.length).toBe(b.map.props.length)
  })

  it('overgrows wilderness and sight clearings with bramble knots that the learner walks through', () => {
    for (const gone of [0, 1, 2, 3]) {
      const slots = [
        { slotId: 'camp-a', archetypeId: 'camp', tier: gone === 3 ? 1 : 0, ...(gone < 3 ? { thorns: { gone, all: 3 } } : {}) },
        { slotId: 'camp-b', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
        { slotId: 'camp-c', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
      ]
      const layout = layWild({
        seed: 7777,
        kind: 'savanna',
        high: 0.19,
        sea: null,
        river: 0,
        west: true,
        slots,
      })
      const stuck = new Map(
        layout.map.plots.flatMap(plot => {
          const post = layout.posts.get(plot.slotId)
          return plot.thorns && post ? [[plot.slotId, post] as const] : []
        }),
      )
      const grown = overgrow(layout.map, 7777, stuck)
      expect(grown.entry).toEqual(layout.middle)
      expect(grown.map.blocked[grown.entry.y * grown.map.width + grown.entry.x]).toBe(0)
      expect(grown.thickets.length).toBeGreaterThan(0)
      for (const plot of grown.roam.plots) {
        if (!plot.thorns) continue
        const route = findRoute(
          grown.roam.width,
          grown.roam.height,
          grown.entry,
          plot.stop,
          (x, y) => (grown.roam.blocked[y * grown.roam.width + x] ? Infinity : 1),
        )
        expect(route, `camp ${plot.slotId} stop should be reachable with gone=${gone}`).not.toBeNull()
      }
    }
  })
})
