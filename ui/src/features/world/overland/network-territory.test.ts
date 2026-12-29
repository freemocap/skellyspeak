// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepPixels, screenOf, type PixelPaper } from '../../../../tests/fixtures/pixel-canvas'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import { DEG } from '../../../domain/world/land'
import type { Net } from '../board/net'
import { baseScale, isFlat, measureViewport, projectPoint, type Camera } from './camera'
import { Territory, type Wave } from './network-territory'
import { pageNear } from './page'

beforeEach(keepPixels)
afterEach(() => vi.restoreAllMocks())

const [WIDE, HIGH] = [320, 240], vp = measureViewport(WIDE, HIGH)
const GLOBE: Camera = { lat: 0, lon: 1, s: 5 }, MAP: Camera = { lat: 0, lon: 1, s: baseScale(vp) }
/** On the globe, or on the map one walks on. */
function draw(territory: Territory, net: Net, eye = GLOBE, { wave = null, chosen = null }: { wave?: Wave | null; chosen?: string | null } = {}): PixelPaper {
  const { ctx, seen } = screenOf(WIDE, HIGH), flat = eye === MAP
  territory.draw(ctx, { vp, eye, sheetAt: flat ? pageNear(eye.lat, eye.lon) : null, grid: { grain: 1, left: 0, top: 0 }, net, chosen, onMap: flat }, wave)
  return seen
}
const everything = (seen: PixelPaper) => Array.from({ length: WIDE * HIGH }, (_, nth) => seen.at(nth % WIDE, Math.floor(nth / WIDE)).join()).join(';')
/** Whether there is anything around the spot that lies so many kilometers east of a hub on the equator. */
function painted(seen: PixelPaper, eye: Camera, lon: number, km: number, reach = 2): boolean {
  const { x, y } = projectPoint(vp, eye, eye === MAP ? pageNear(eye.lat, eye.lon) : null, { lat: 0, lon: lon + km / DEG })
  return Array.from({ length: (reach * 2 + 1) ** 2 }, (_, nth) => seen.at(Math.round(x) - reach + nth % (reach * 2 + 1), Math.round(y) - reach + Math.floor(nth / (reach * 2 + 1)))).some(([, , , alpha]) => alpha > 0)
}

it('draws the rim of what a hub holds as far out as it goes, on the globe and on the map', () => {
  expect(isFlat(vp, MAP.s, true)).toBe(true)
  const net = netOf([hubAt('one', 1, { radiusKm: 100 })])
  for (const eye of [GLOBE, MAP]) {
    const seen = draw(new Territory(), net, eye)
    expect(painted(seen, eye, 1, 100), 'at the edge').toBe(true)
    // The land in the middle is as it is, and beyond it nobody has painted anything.
    expect(painted(seen, eye, 1, 25), 'near the town').toBe(false)
    expect(painted(seen, eye, 1, 118), 'outside').toBe(false)
  }
})

it('leaves everything as it was where the wave of a new town has not been yet', () => {
  const [old, fresh] = [hubAt('old', 0), hubAt('new', 2, { languageId: 'english' })], before = netOf([old]), after = netOf([old, fresh], [linkOf('old', 'new', 222, 'border')])
  const wave = (km: number, light: number): Wave => ({ from: 'new', km, to: 400, light })
  const [was, is] = [everything(draw(new Territory(), before)), everything(draw(new Territory(), after))]
  expect(was).not.toBe(is)
  expect(everything(draw(new Territory(), after, GLOBE, { wave: wave(0, 1) }))).toBe(was)
  expect(everything(draw(new Territory(), after, GLOBE, { wave: wave(400, 0) }))).toBe(is)
  // On its way it is brighter than either of them, and the far side of the old town has not changed.
  const seen = draw(new Territory(), after, GLOBE, { wave: wave(130, 1) })
  expect(painted(seen, GLOBE, 2, 120)).toBe(true)
  expect(everything(seen)).not.toBe(was)
  const far = (paper: PixelPaper) => Array.from({ length: 60 * HIGH }, (_, nth) => paper.at(nth % 60, Math.floor(nth / 60)).join()).join(';')
  expect(far(seen)).toBe(far(draw(new Territory(), before)))
})

it('takes room for what was before only while a town joins', () => {
  const territory = new Territory(), net = netOf([hubAt('old', 0), hubAt('new', 2)])
  draw(territory, net)
  const usual = territory.bytes
  expect(usual).toBeGreaterThan(0)
  draw(territory, net, GLOBE, { wave: { from: 'new', km: 50, to: 400, light: 1 } })
  expect(territory.bytes).toBeGreaterThan(usual)
  draw(territory, net)
  expect(territory.bytes).toBe(usual)
  territory.rest()
  expect(territory.bytes).toBe(0)
  // It is there again as soon as somebody looks.
  expect(everything(draw(territory, net))).toBe(everything(draw(new Territory(), net)))
})

it('shows who is chosen, and does not measure the ground again for it', () => {
  const territory = new Territory(), net = netOf([hubAt('one', 1)]), survey = vi.spyOn(territory as unknown as { survey: () => void }, 'survey')
  const plain = everything(draw(territory, net))
  expect(everything(draw(territory, net, GLOBE, { chosen: 'one' }))).not.toBe(plain)
  expect(survey).toHaveBeenCalledTimes(1)
  draw(territory, net, { ...GLOBE, lon: 1.5 })
  expect(survey).toHaveBeenCalledTimes(2)
})
