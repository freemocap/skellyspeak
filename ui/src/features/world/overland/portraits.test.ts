// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordCanvases } from '../../../../tests/fixtures/canvas'
import { kmTo } from '../../../domain/world/land'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { SOLID_IN, shows, type Portrait } from '../town/portrait'
import { closest, measureViewport, type Camera } from './camera'
import { PER_TILE } from './dive'
import { offPage, onPage, pageNear } from './page'
import { Portraits, footOn, inVillage } from './portraits'

const vp = measureViewport(1280, 720, 1)
const TOWN = { lat: 17.05, lon: -96.7 }, on = pageNear(TOWN.lat, TOWN.lon)
const [width, height] = [COUNTRY.width * TILE, COUNTRY.height * TILE], village = { width: 40 * TILE, height: 30 * TILE }
const strip = (wide: number, high: number) => Object.assign(document.createElement('canvas'), { width: wide, height: high })
const portrait = (place: string, tint: Portrait['tint'] = [255, 255, 255]): Portrait => ({
  place, at: TOWN, art: strip(width, height), rim: [{ x: 0, y: 0, art: strip(width, 184) }, { x: 0, y: height - 184, art: strip(width, 184) }],
  whole: { left: (village.width - width) / 2, top: (village.height - height) / 2, width, height }, village, start: { x: 320, y: 470 }, look: { x: 320, y: 458 }, high: null, tint,
})
let canvases: ReturnType<typeof recordCanvases>
let solid: number
const open = () => new Portraits({ whereOf: ({ at }) => at, aside: () => 1, solid: () => solid })
/** Right above the middle of the village. */
const above = (s: number): Camera => ({ ...inVillage(on, TOWN, { x: village.width / 2, y: village.height / 2 }, village), s })
beforeEach(() => { canvases = recordCanvases(); solid = 0 })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('where a village lies on the map', () => {
  it('has its middle over the tile that its sign stands on', () => {
    const foot = footOn(on, TOWN), middle = onPage(on, above(1).lat, above(1).lon)
    expect(middle.x).toBeCloseTo(foot.x, 6)
    expect(middle.y).toBeCloseTo(foot.y - 0.5, 6)
    // The village is two tiles of the map wide, of 15 km each.
    expect(kmTo(inVillage(on, TOWN, { x: 0, y: 240 }, village), inVillage(on, TOWN, { x: village.width, y: 240 }, village)) / 15).toBeCloseTo(village.width / PER_TILE, 1)
    expect(offPage(on, foot.x, foot.y - 0.5)).toEqual(expect.objectContaining({ lat: above(1).lat }))
  })
})

describe('the picture of a village on the map', () => {
  it('comes in while somebody gets as close as the map goes, and not before', () => {
    const all = open()
    all.add(portrait('town'))
    expect(all.much('town', vp, closest(vp))).toBe(0)
    all.tick(1, false)
    expect(all.much('town', vp, closest(vp) * 0.7)).toBe(0)
    expect(all.much('town', vp, closest(vp) * 0.85)).toBeGreaterThan(0)
    expect(all.much('town', vp, closest(vp))).toBe(1)
    expect(all.much('somewhere else', vp, closest(vp))).toBe(0)
  })

  it('has been there all along for whoever comes up out of it', () => {
    const all = open()
    all.add(portrait('town'), true)
    expect(all.much('town', vp, closest(vp))).toBe(1)
  })

  it('is drawn where it lies, with each of its pixels as large as in the village', () => {
    const all = open(), paper = strip(vp.width, vp.height)
    all.add(portrait('town'), true)
    const [art] = canvases.during(paper, () => all.draw(paper.getContext('2d')!, vp, above(PER_TILE * 3), on))
    expect(art.width / art.part.width).toBeCloseTo(3, 6)
    // The spot in the middle of the screen is the middle of the village.
    expect(art.part.x + (vp.width / 2 - art.x) / 3).toBeCloseTo(width / 2, 0)
    expect(art.part.y + (vp.height / 2 - art.y) / 3).toBeCloseTo(height / 2, 0)
  })

  it('has its edges filled in for whoever is about to see nothing else', () => {
    const all = open(), paper = strip(vp.width, vp.height), draw = () => canvases.during(paper, () => all.draw(paper.getContext('2d')!, vp, above(PER_TILE * 0.7), on))
    all.add(portrait('town'), true)
    expect(draw()).toHaveLength(1)
    solid = 0.5
    const strokes = draw()
    expect(strokes).toHaveLength(3)
    expect(strokes.slice(1).every(({ alpha }) => alpha === 0.5)).toBe(true)
    // Each strip lies on the edge that it was cut from.
    expect(strokes[1].y).toBeCloseTo(strokes[0].y, 0)
    expect(strokes[2].y + strokes[2].height).toBeCloseTo(strokes[0].y + strokes[0].height, 0)
  })

  it('hides all else once it fills the screen, with its soft edges or without', () => {
    const all = open()
    all.add(portrait('town'), true)
    expect(all.hides(vp, above(closest(vp)), on)).toBe(false)
    expect(all.hides(vp, above(PER_TILE * 3), on)).toBe(true)
    // As far down as one can look, there are only the edges.
    const low = { ...inVillage(on, TOWN, { x: 320, y: (village.height + height) / 2 - 140 }, village), s: PER_TILE * 3 }
    expect(all.hides(vp, low, on)).toBe(false)
    solid = 1
    expect(all.hides(vp, low, on)).toBe(true)
  })

  it('takes on the light of its day on the way down', () => {
    const all = open()
    all.add(portrait('noon'), true)
    all.add(portrait('night', [100, 110, 160]), true)
    expect(all.light('noon', vp, PER_TILE * 3)).toBeNull()
    expect(all.light('night', vp, closest(vp) * 0.9)).toBeNull()
    expect(all.light('night', vp, closest(vp) * 1.4)![0]).toBeGreaterThan(100)
    expect(all.light('night', vp, PER_TILE * 3)).toEqual([100, 110, 160])
  })

  it('is kept for two of them, and the memory of the others is given back at once', () => {
    const all = open(), [first, second, third] = ['a', 'b', 'c'].map(place => portrait(place))
    all.add(first); all.add(second)
    const bytes = all.bytes
    expect(bytes).toBeGreaterThanOrEqual(width * height * 4 * 2)
    all.add(third)
    expect(all.of('a')).toBeNull()
    expect([first.art.width, ...first.rim.map(({ art }) => art.width)]).toEqual([0, 0, 0])
    expect(all.bytes).toBe(bytes)
    all.drop()
    expect(all.bytes).toBe(0)
    expect(second.art.width).toBe(0)
  })
})

describe('its soft edge', () => {
  it('lets nothing of it be seen at its very border, and all of it farther in', () => {
    for (let n = 0; n <= 20; n += 1) {
      const [x, y] = [n / 20 * COUNTRY.width, n / 20 * COUNTRY.height]
      for (const [px, py] of [[x, 0], [x, COUNTRY.height], [0, y], [COUNTRY.width, y]]) expect(shows(px, py)).toBe(0)
    }
    const [across, down] = [SOLID_IN.x / TILE, SOLID_IN.y / TILE]
    for (let y = down; y <= COUNTRY.height - down; y += 3) for (let x = across; x <= COUNTRY.width - across; x += 3) {
      // Its corners are round, so there is a little less of it there.
      const corner = Math.min(x - across, COUNTRY.width - across - x) < 14 && Math.min(y - down, COUNTRY.height - down - y) < 10
      expect(shows(x, y), `${x},${y}`).toBeGreaterThan(corner ? 0.5 : 0.98)
    }
  })
})
