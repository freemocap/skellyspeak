// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { firstSight } from './camera'
import { createTownEngine } from './engine'
import { SOLID_IN, lookIn, portraitOf, startIn, type Portrait } from './portrait'
import { raiseScenery, type Scenery } from './scenery'
import { sceneryPlan } from './studio'

const village = createWorldStandIn({ villages: ['oaxaca-valley'] }).snapshot.villages[0], AT = { lat: village.globeLat, lon: village.globeLon }
let canvases: ReturnType<typeof recordCanvases>
let scenery: Scenery
let portrait: Portrait
const breathe = vi.fn(async () => {})
beforeAll(async () => {
  canvases = recordCanvases()
  scenery = await raiseScenery(sceneryPlan(village, worldCatalog, new Date('2026-07-01T12:00:00Z'), null), async () => {})
  portrait = await portraitOf(village.regionId, AT, scenery, 60, breathe)
}, 30_000)
beforeEach(() => { vi.useRealTimers() })
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the picture of a village', () => {
  it('has all of the land around it, one pixel for each of the village', () => {
    expect([portrait.art.width, portrait.art.height]).toEqual([COUNTRY.width * TILE, COUNTRY.height * TILE])
    expect(portrait.whole).toMatchObject({ width: portrait.art.width, height: portrait.art.height })
    expect(portrait.village).toEqual({ width: 640, height: 480 })
    // Its corner is so far out that the village is in the middle.
    expect(portrait.whole.left * 2 + portrait.whole.width).toBeCloseTo(640, -2)
  })

  it('shows the houses that stand there where they stand', () => {
    const drawn = canvases.on(portrait.art).filter(({ kind }) => kind === 'image')
    const houses = scenery.things.filter(({ sign }) => sign)
    expect(houses.length).toBeGreaterThan(3)
    for (const { x, y, box, slotId } of houses) {
      const [left, top] = [x + box.left - portrait.whole.left, y + box.top - portrait.whole.top]
      expect(drawn.some(stroke => stroke.x <= left + 1 && stroke.y <= top + 1 && stroke.x + stroke.width >= left + box.width - 1 && stroke.y + stroke.height >= top + box.height - 1 && stroke.width < 400), `${slotId}`).toBe(true)
    }
  })

  it('is cut soft at its edges, and what was there is kept beside it', () => {
    const strokes = canvases.on(portrait.art)
    expect(strokes[strokes.length - 1]).toMatchObject({ blend: 'destination-in', x: 0, y: 0, width: portrait.art.width, height: portrait.art.height })
    expect(portrait.rim).toHaveLength(4)
    // Together the strips are the whole rim: nothing of it is missing, and nothing in it twice.
    const covered = (x: number, y: number) => portrait.rim.filter(strip => x >= strip.x && y >= strip.y && x < strip.x + strip.art.width && y < strip.y + strip.art.height).length
    for (let y = 0; y < portrait.art.height; y += 37) for (let x = 0; x < portrait.art.width; x += 41) {
      const inside = x >= SOLID_IN.x + 1 && y >= SOLID_IN.y + 1 && x < portrait.art.width - SOLID_IN.x - 1 && y < portrait.art.height - SOLID_IN.y - 1
      const near = x < SOLID_IN.x - 1 || y < SOLID_IN.y - 1 || x >= portrait.art.width - SOLID_IN.x + 1 || y >= portrait.art.height - SOLID_IN.y + 1
      if (inside) expect(covered(x, y)).toBe(0)
      if (near) expect(covered(x, y), `${x},${y}`).toBe(1)
    }
    for (const { x, y, art } of portrait.rim) expect(canvases.on(art)[0]).toMatchObject({ art: portrait.art, part: { x, y, width: art.width, height: art.height } })
  })

  it('is drawn a little at a time, so that nothing else has to wait for it', () => { expect(breathe.mock.calls.length).toBeGreaterThanOrEqual(5) })

  it('says how light it is there', async () => {
    const night = await portraitOf(village.regionId, AT, scenery, -40, breathe)
    expect(portrait.tint).toEqual([255, 255, 255])
    expect(night.tint[0]).toBeLessThan(200)
  })
})

describe('what somebody sees first', () => {
  it.each([[900, 600], [1300, 700], [390, 800]])('is the same on the map and in the village, on a screen of %i by %i', (width, height) => {
    vi.useFakeTimers()
    const canvas = layOut(document.createElement('canvas'), { width, height }), layer = document.createElement('div')
    const town = createTownEngine({ canvas, layer, events: { near: vi.fn(), reached: vi.fn(), greeting: vi.fn(), walking: vi.fn(), step: vi.fn(), water: vi.fn(), away: vi.fn() } })
    town.enter(scenery, [], 'road')
    town.setActive(true)
    vi.advanceTimersByTime(50)
    const sight = firstSight({ width, height }, 1, portrait.village, portrait.whole, lookIn(scenery)), { hero, ...seen } = town.seen()!
    expect(seen.sight.zoom).toBeCloseTo(sight.zoom, 6)
    expect(seen.sight.x).toBeCloseTo(sight.x, 0)
    expect(seen.sight.y).toBeCloseTo(sight.y, 0)
    expect(hero.x).toBeCloseTo(startIn(scenery).x, 0)
    town.dispose()
  })
})
