import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layouts, planAt } from '../../../../tests/fixtures/town'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { KINDS } from '../../../domain/world/land'
import { layOutskirts, type Outland } from '../../../domain/world/outskirts'
import { overgrow } from '../../../domain/world/thorns'
import { TILE, layTown, type Patches, type TownSetting } from '../../../domain/world/town'
import { drained } from '../../../domain/world/work'
import { RAMPS, channels, mix } from '../art/palette'
import { LAWN } from '../overland/page'
import { landOrder, paintingLand, type LandOrder } from './land'

const { look } = worldCatalog.regions.regions[0]
function order(setting: TownSetting, closed: (archetypeId: string) => Patches | undefined = () => undefined, shades: LandOrder['shades'] = []): LandOrder {
  const plan = planAt(layouts[0][1], 917, 2), map = layTown({ ...plan, setting, slots: plan.slots.map(slot => ({ ...slot, thorns: closed(slot.archetypeId) })) }), { tiles, thickets } = overgrow(map, 917)
  return landOrder(layOutskirts(map, tiles, 917, thickets), map, { look, seed: 917, snowy: false, shades, overrun: tiles.some(Boolean) })
}
/** How far a color is from gray. */
const colorful = (tone: number) => { const [red, green, blue] = channels(tone); return Math.max(red, green, blue) - Math.min(red, green, blue) }

describe('the land of a village and all around it', () => {
  it('loses its color where the brambles have it, and only there', () => {
    const [free, theirs] = [order('crossroads'), order('crossroads', id => id === 'workshop' ? { gone: 0, all: 3 } : undefined)]
    const [before, after] = [free, theirs].map(one => drained(paintingLand({ ...one, map: free.map })).land)
    let [held, lost, open, kept] = [0, 0, 0, 0]
    for (let ty = 0; ty < theirs.map.height; ty += 1) for (let tx = 0; tx < theirs.map.width; tx += 1) {
      const n = (ty * TILE + 8) * before.width + tx * TILE + 8, near = [-2, -1, 0, 1, 2].flatMap(dy => [-2, -1, 0, 1, 2].map(dx => theirs.held[Math.max(0, Math.min(theirs.map.height - 1, ty + dy)) * theirs.map.width + Math.max(0, Math.min(theirs.map.width - 1, tx + dx))]))
      if (near.every(Boolean)) { held += 1; lost += Number(colorful(after.data[n]) < colorful(before.data[n])) }
      if (!near.some(Boolean)) { open += 1; kept += Number(after.data[n] === before.data[n]) }
    }
    expect(held).toBeGreaterThan(40)
    expect(lost / held).toBeGreaterThan(0.95)
    expect(open).toBeGreaterThan(held)
    expect(kept).toBe(open)
  }, 20_000)

  it('is as the map has it where its picture goes over into that, and as the village has it before', () => {
    const one = order('crossroads'), { map, village } = one, own = drained(paintingLand(one)).land
    const { broad, dark, stalk, tip } = LAWN[KINDS.indexOf('desert')], sands = new Set([...broad, dark, stalk, tip]), snow = new Set(RAMPS.snow)
    const kinds = (of: 'desert' | 'temperate'): Outland => ({ kinds: new Uint8Array(map.width * map.height).fill(KINDS.indexOf(of)), sea: null })
    const [sandy, snowed] = [{ ...one, onMap: kinds('desert') }, { ...one, onMap: kinds('temperate'), snowy: true }].map(there => drained(paintingLand(there)).land)
    let [near, far] = [0, 0]
    for (let ty = 2; ty < map.height - 2; ty += 1) for (let tx = 2; tx < map.width - 2; tx += 1) {
      if ([-2, -1, 0, 1, 2].some(dy => [-2, -1, 0, 1, 2].some(dx => map.ground[(ty + dy) * map.width + tx + dx] !== 'grass'))) continue
      const [right, down] = [Math.abs(tx - village.left - village.width / 2), Math.abs(ty - village.top - village.height / 2)], n = (ty * TILE + 8) * own.width + tx * TILE + 8
      if (right < 17 && down < 9) { near += 1; expect(sandy.data[n]).toBe(own.data[n]) }
      if (Math.hypot(right * 0.75, down) > 31) { far += 1; expect(sands.has(sandy.data[n]), `at ${tx},${ty}`).toBe(true); expect(snow.has(snowed.data[n])).toBe(false) }
    }
    expect(near).toBeGreaterThan(20)
    expect(far).toBeGreaterThan(400)
  }, 20_000)

  it('has one kind of land beside another where the map has them, and what lies between is some of both', () => {
    const one = order('crossroads'), { map } = one, [desert, meadow] = [KINDS.indexOf('desert'), KINDS.indexOf('temperate')]
    const { land } = drained(paintingLand({ ...one, onMap: { kinds: Uint8Array.from({ length: map.width * map.height }, (_, n) => n % map.width < map.width / 2 ? desert : meadow), sea: null } }))
    const share = (kind: number, from: number, to: number) => { const tones = new Set([...LAWN[kind].broad, LAWN[kind].dark, LAWN[kind].stalk, LAWN[kind].tip]); let [is, all] = [0, 0]; for (let ty = 0; ty < 5; ty += 1) for (let tx = from; tx < to; tx += 1) { if ([0, 1, 2].some(dy => [-2, -1, 0, 1, 2].some(dx => map.ground[(ty + dy) * map.width + tx + dx] !== 'grass'))) continue; for (let nth = 0; nth < TILE * TILE; nth += 7) { all += 1; is += Number(tones.has(land.data[(ty * TILE + Math.floor(nth / TILE)) * land.width + tx * TILE + nth % TILE])) } } expect(all).toBeGreaterThan(200); return is / all }
    expect(share(desert, 20, 50)).toBe(1)
    expect(share(meadow, 60, 90)).toBe(1)
    expect(share(desert, 53, 57)).toBeGreaterThan(0.2)
    expect(share(meadow, 53, 57)).toBeGreaterThan(0.2)
  }, 20_000)

  it('has the sea in the colors of the map far out, and in its own in the harbor', () => {
    const one = order('harbor'), { map, village } = one, { water } = RAMPS, size = map.width * map.height, own = drained(paintingLand(one)).land
    const sea = { out: Float32Array.from({ length: size }, (_, n) => Math.max(0, Math.floor(n / map.width) - village.top - 25)), swell: new Float32Array(size) }
    const { land } = drained(paintingLand({ ...one, onMap: { kinds: new Uint8Array(size).fill(KINDS.indexOf('temperate')), sea } })), row = (tile: number) => Array.from({ length: 40 * TILE }, (_, nth) => land.data[(tile * TILE + 8) * land.width + (village.left + 1) * TILE + nth])
    // In steps from light to dark, just as the leaves of the map have them, whatever waves there still are.
    const charted = [mix(water[4], water[5], 0.3), water[4], water[3], mix(water[3], water[2], 0.5)]
    for (const [tile, tone] of [[village.top + 56, water[3]], [village.top + 54, water[3]]] as const) if (tile < map.height) expect(row(tile).filter(is => is === tone).length / row(tile).length).toBeGreaterThan(0.9)
    expect(row(map.height - 2).every(tone => [...charted, water[1], water[5]].includes(tone))).toBe(true)
    const inside = (village.top + 27) * TILE * land.width + (village.left + 20) * TILE
    expect(land.data[inside]).toBe(own.data[inside])
  }, 20_000)

  it('has a shade under whatever stands there', () => {
    const [bare, shaded] = [[], [{ x: 200, y: 300, shade: 30 }]].map(shades => { const one = order('crossroads', undefined, shades); return { land: drained(paintingLand(one)).land, village: one.village } })
    const { land, village } = shaded, at = (300 + village.top * TILE) * land.width + 200 + village.left * TILE
    expect(land.data[at]).not.toBe(bare.land.data[at])
    expect(land.data.reduce((sum, tone, n) => sum + Number(tone !== bare.land.data[n]), 0)).toBeLessThan(30 * 30)
  }, 20_000)

  it('says where its water moves, if there is any', () => {
    const [river, dry] = ['river-crossing', 'plaza-cathedral'].map(setting => drained(paintingLand(order(setting as TownSetting))).waterBounds)
    expect(river!.height).toBeGreaterThan(20 * TILE)
    expect(river!.width).toBeLessThan(15 * TILE)
    expect(dry).toBeNull()
  }, 20_000)
})

describe('who paints it', () => {
  const small = { ...order('crossroads') }
  beforeEach(() => { vi.resetModules() })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
  const breathe = vi.fn(async () => {})

  it('is the page itself where there is no worker', async () => {
    const { layLand } = await import('./land-worker')
    const art = await layLand(small, breathe)
    expect(art.land.width).toBe(small.map.width * TILE)
    expect(breathe).toHaveBeenCalled()
  }, 20_000)

  it('is a worker, which the page waits for without doing anything', async () => {
    const [made, sent]: [unknown[], unknown[]] = [[], []]
    vi.stubGlobal('Worker', class { onmessage: ((event: { data: unknown }) => void) | null = null; constructor() { made.push(this) } postMessage(order: { id: number }) { sent.push(order); queueMicrotask(() => this.onmessage?.({ data: { id: order.id, art: 'painted elsewhere' } })) } terminate() {} })
    vi.stubGlobal('window', globalThis)
    const { layLand } = await import('./land-worker')
    breathe.mockClear()
    await expect(layLand(small, breathe)).resolves.toBe('painted elsewhere')
    await expect(layLand(small, breathe)).resolves.toBe('painted elsewhere')
    expect(made).toHaveLength(1)
    expect(breathe).not.toHaveBeenCalled()
  }, 20_000)

  it('is the page again if the worker cannot start', async () => {
    vi.stubGlobal('Worker', class { onerror: (() => void) | null = null; postMessage() { queueMicrotask(() => this.onerror?.()) } terminate() {} })
    vi.stubGlobal('window', globalThis)
    const { layLand } = await import('./land-worker')
    const art = await layLand(small, breathe)
    expect(art.land.width).toBe(small.map.width * TILE)
  }, 20_000)
})
