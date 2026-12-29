import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layouts, planAt } from '../../../../tests/fixtures/town'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { layOutskirts } from '../../../domain/world/outskirts'
import { overgrow } from '../../../domain/world/thorns'
import { TILE, layTown, type Patches, type TownSetting } from '../../../domain/world/town'
import { drained } from '../../../domain/world/work'
import { channels } from '../art/palette'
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
