import { describe, expect, it } from 'vitest'
import { TILE } from '../../../../domain/world/town'
import { layWild, wildLookFor } from '../../../../domain/world/wild'
import type { At, Kind } from '../../../../domain/world/land'
import { PLAIN } from '../cityscape'
import { LANDMARKS, type Landmark } from '../landmarks'
import { CLEAR } from '../palette'
import type { Sprite } from '../pixels'
import { heap, type Drawn } from './heap'
import { sightScene } from './index'
import { nearestOf, type Piece, type Where } from './scene'

const LANDS = ['temperate', 'jungle', 'desert', 'snowcap'] as const satisfies readonly Kind[]
const somewhere = (land: Kind, seed = 4711, at: At = { lat: 45, lon: 10 }): Where => ({ land, warm: land === 'jungle' || land === 'desert', snowy: land === 'snowcap', look: PLAIN, trees: wildLookFor({ seed, kind: land, west: false }).trees, seed, at })
const pictures = ({ draw }: Piece): readonly Drawn[] => { const made = draw(); return 'art' in made ? [made] : made }
const painted = ({ data }: Sprite) => data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
/** What is drawn of the largest thing there. */
const main = (kind: Landmark, where: Where) => [...pictures(sightScene(kind, where).pieces[0])[0].art.data].join()

describe('what there is to see at a place', () => {
  it.each(LANDMARKS)('is a whole scene for %s, on land that has room for it', kind => {
    for (const land of LANDS) {
      const scene = sightScene(kind, somewhere(land)), { wide, deep, pieces } = scene
      expect(pieces.length).toBeGreaterThan(0)
      expect(new Set(pieces.map(({ key }) => key)).size, 'every piece has a name of its own').toBe(pieces.length)
      for (const piece of pieces) {
        expect(Math.abs(piece.x), `${kind} in ${land}: ${piece.key}`).toBeLessThanOrEqual((wide / 2 + 1) * TILE)
        expect(piece.back).toBeGreaterThanOrEqual(0)
        expect(piece.back, `${kind} in ${land}: ${piece.key}`).toBeLessThanOrEqual((deep + 1) * TILE)
      }
    }
  }, 20_000)

  it.each(LANDMARKS)('is drawn for %s, and whatever moves there stays in its place', kind => {
    const pieces = sightScene(kind, somewhere('temperate')).pieces.map(pictures)
    expect(pieces.some(([{ art }]) => painted(art) > 200)).toBe(true)
    for (const frames of pieces) for (const { art, ax, ay } of frames) expect([art.width, art.height, ax, ay]).toEqual([frames[0].art.width, frames[0].art.height, frames[0].ax, frames[0].ay])
  })

  it('is the same at every visit', () => {
    for (const kind of ['mountain', 'forest', 'ruins', 'lake', 'castle'] as const) {
      const [one, other] = [0, 1].map(() => sightScene(kind, somewhere('temperate', 99)).pieces.map(piece => pictures(piece).map(({ art }) => [...art.data].join())))
      expect(one).toEqual(other)
    }
  })

  it('looks like what people have built in that part of the world', () => {
    const [luxor, athens, tikal, angkor] = [[25.7, 32.6], [38, 23.7], [17.2, -89.6], [13.4, 103.9]].map(([lat, lon]) => main('ruins', somewhere('temperate', 7, { lat, lon })))
    expect(new Set([luxor, athens, tikal, angkor]).size).toBe(4)
    const [kyoto, madurai, yangon] = [[35, 135.8], [9.9, 78.1], [16.8, 96.1]].map(([lat, lon]) => main('shrine', somewhere('jungle', 7, { lat, lon })))
    expect(new Set([kyoto, madurai, yangon]).size).toBe(3)
    const [djenne, isfahan] = [[13.9, -4.6], [32.7, 51.7]].map(([lat, lon]) => main('mosque', somewhere('desert', 7, { lat, lon })))
    expect(djenne).not.toBe(isfahan)
  })

  it('goes by whatever is the nearest, across the date line as well', () => {
    const all = [['east', [0, 179]], ['west', [0, -90]]] as const
    expect(nearestOf(all, somewhere('jungle', 1, { lat: 0, lon: -178 }))).toBe('east')
    expect(nearestOf(all, somewhere('jungle', 1, { lat: 10, lon: -80 }))).toBe('west')
  })

  it('stands on ground that nobody walks on, and leaves room for everybody who waits before it', () => {
    const slots = ['a', 'b', 'c'].map(slotId => ({ slotId, archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } }))
    for (const kind of LANDMARKS) for (const seed of [3, 88, 1204]) {
      const scene = sightScene(kind, somewhere('temperate', seed)), { map, posts, sight } = layWild({ seed, kind: 'temperate', high: 0.4, sea: null, river: seed % 2 ? 4 : 0, west: false, sight: scene, slots })
      expect(posts.size).toBe(3)
      for (const post of posts.values()) {
        expect(map.blocked[post.y * map.width + post.x], `${kind} ${seed}`).toBe(0)
        // Nobody stands behind it, where they could not be seen.
        if (post.y <= sight!.y) expect(Math.abs(post.x - sight!.x)).toBeGreaterThan(scene.wide / 2)
      }
    }
  })
})

describe('land that rises', () => {
  const tone = () => 0xff445566
  it('is as wide as it is on the ground, and as tall as it rises', () => {
    const hill = heap({ half: 40, deep: 60, edge: 0xff000000, tone, high: (x, back) => Math.max(0, 50 - Math.hypot(x, back - 30) * 1.4) })
    expect(hill.art.width).toBe(83)
    expect(hill.art.height).toBeGreaterThan(60)
    expect(painted(hill.art)).toBeGreaterThan(1_500)
  })
  it('hides what lies behind it, and shows how deep a gorge is', () => {
    const seen = (high: number, from: number, to: number) => painted(heap({ half: 10, deep: 40, edge: 0xff000000, tone, lined: false, fades: 0, high: (_, back) => (back > from && back < to ? high : 0) }).art)
    expect(seen(60, 10, 14)).toBeGreaterThan(seen(20, 10, 14) * 2)
    expect(seen(-24, 4, 36)).toBeGreaterThan(0)
    // Into a narrow one nobody can look from here.
    expect(seen(-24, 10, 14)).toBe(0)
  })
  it('is not there where the ground is flat', () => { expect(painted(heap({ half: 8, deep: 8, edge: 0xff000000, tone, high: () => 0 }).art)).toBe(0) })
})
