// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepPixels, screenOf, type PixelPaper } from '../../../../tests/fixtures/pixel-canvas'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import type { Net } from '../board/net'
import { channels, color } from '../art/palette'
import { closest, measureViewport, projectPoint, type Camera } from './camera'
import { planJoin } from './network-join'
import { SkellyNetPainter, type SkellyNetDrawArgs } from './network-painter'

beforeEach(keepPixels)
afterEach(() => vi.restoreAllMocks())

const [WIDE, HIGH] = [320, 240], vp = measureViewport(WIDE, HIGH), EYE: Camera = { lat: 0, lon: 1, s: 5 }
const spotOf = (lon: number, eye = EYE) => projectPoint(vp, eye, null, { lat: 0, lon })
/** What one sees at a moment, with everything that stands over the houses. */
function look(painter: SkellyNetPainter, network: Net | null, clock = 0, more: Partial<SkellyNetDrawArgs> = {}): PixelPaper {
  const { ctx, seen } = screenOf(WIDE, HIGH), eye = more.eye ?? EYE
  painter.draw(ctx, { vp, eye, sheetAt: null, network, project: at => projectPoint(vp, eye, null, at), selectedPlaceId: null, clock, still: false, globeGrain: 1, ...more })
  painter.drawOver(ctx)
  return seen
}
const everything = (seen: PixelPaper) => Array.from({ length: WIDE * HIGH }, (_, nth) => seen.at(nth % WIDE, Math.floor(nth / WIDE)).join()).join(';')
/** Whether there is one of these colors near a spot. */
function shows(seen: PixelPaper, { x, y }: { x: number; y: number }, tones: readonly string[], reach = 7): boolean {
  const wanted = tones.map(tone => channels(color(tone)).slice(0, 3).join())
  for (let row = -reach; row <= reach; row += 1) for (let column = -reach; column <= reach; column += 1) { const [red, green, blue, alpha] = seen.at(Math.round(x) + column, Math.round(y) + row); if (alpha > 200 && wanted.includes([red, green, blue].join())) return true }
  return false
}
const ROAD = ['ffcc4a', 'fff0a8', 'cf8f2c'], BRIDGE = ['86ecd2', 'd6fff2', '3a9c8c'], BORDER = ['b87cf0', 'ecd0ff']

const near = netOf([hubAt('new', 0), hubAt('far', 3), hubAt('close', -1)], [linkOf('far', 'new', 334), linkOf('new', 'close', 111)])
const miss = netOf([hubAt('new', 0), hubAt('other', 3)], [], [{ villageId: 'new', otherId: 'at-missed', otherName: 'missed', shortKm: 74, rankThatReaches: 2 }])
const placeOf = (id: string) => id === 'at-missed' ? { at: { lat: 0, lon: 2 }, houses: null, picture: 0 } : null

it('links towns with what there is between them', () => {
  const [one, other] = [hubAt('one', 0), hubAt('other', 3, { languageId: 'english' })], middle = spotOf(1.5)
  const kinds = (kind?: string) => { const seen = look(new SkellyNetPainter(), netOf([one, other], kind ? [linkOf('one', 'other', 334, kind)] : [])); return [ROAD, BRIDGE, BORDER].map(tones => shows(seen, { x: middle.x, y: middle.y - (kind === 'bridge' ? 12 : 0) }, tones)) }
  expect([kinds(), kinds('road'), kinds('bridge'), kinds('border')]).toEqual([[false, false, false], [true, false, false], [false, true, false], [false, false, true]])
})

it('lets the lines of a town that joins go out one by one, and is over when all of it is there', () => {
  const painter = new SkellyNetPainter(), { links, lasts } = planJoin(near, 'new')!, [toClose, toFar] = [spotOf(-0.5), spotOf(1.5)]
  look(painter, near, 9)
  expect(painter.joining).toBe(false)
  painter.join('new')
  expect(painter.joining).toBe(true)

  const roads = (clock: number) => { const seen = look(painter, near, clock); return [shows(seen, toClose, ROAD, 4), shows(seen, toFar, ROAD, 4), [...painter.naming], painter.linked] }
  // Its time is the clock of the pictures, from the first one on.
  expect(painter.linked).toBeNull()
  expect(roads(10)).toEqual([false, false, ['at-new'], 0])
  expect(roads(10 + links[0].to)).toEqual([true, false, ['at-new', 'at-close'], 1])
  expect(roads(10 + links[1].to)).toEqual([true, true, ['at-new', 'at-close', 'at-far'], 2])
  expect(painter.joining).toBe(true)

  // At the end it is the same picture that everybody sees from then on.
  const end = 10 + lasts + 0.01
  expect(everything(look(painter, near, end))).toBe(everything(look(new SkellyNetPainter(), near, end)))
  expect([painter.joining, painter.naming.size, painter.linked]).toEqual([false, 0, null])
})

it('is simply there for whoever wants no motion', () => {
  const painter = new SkellyNetPainter()
  painter.join('new')
  expect(everything(look(painter, near, 3, { still: true }))).toBe(everything(look(new SkellyNetPainter(), near, 3, { still: true })))
  expect(painter.joining).toBe(false)
})

it('waits until the camera is there, and a later flight does not start it again', () => {
  const painter = new SkellyNetPainter(), { lasts } = planJoin(near, 'new')!, before = netOf([hubAt('far', 3), hubAt('close', -1)])
  painter.join('new')
  // Whoever chose the new town sees nothing of it but the dots of its reach, which come later as well.
  expect(everything(look(painter, near, 1, { hold: true }))).toBe(everything(look(new SkellyNetPainter(), before, 1)))
  look(painter, near, 6, { hold: true })
  expect([painter.joining, painter.naming.size, painter.linked]).toEqual([true, 0, null])
  look(painter, near, 7)
  look(painter, near, 7 + lasts / 2, { hold: true })
  expect(painter.joining).toBe(true)
  look(painter, near, 7 + lasts + 0.01, { hold: true })
  expect(painter.joining).toBe(false)
})

it('gives up on a town that never comes', () => {
  for (const network of [near, null]) {
    const painter = new SkellyNetPainter()
    painter.join('nowhere')
    look(painter, network, 1)
    look(painter, network, 2.4)
    expect(painter.joining).toBe(true)
    look(painter, network, 2.6)
    expect(painter.joining).toBe(false)
  }
  // The network may come a little later than the news of it.
  const painter = new SkellyNetPainter()
  painter.join('new')
  look(painter, null, 1)
  look(painter, near, 2)
  look(painter, near, 3)
  expect([painter.joining, painter.naming.has('at-new')]).toEqual([true, true])
})

it('leads to the town that the chosen hub is a little short of', () => {
  const painter = new SkellyNetPainter(), goal = (more: Partial<SkellyNetDrawArgs>) => { look(painter, miss, 1, more); return painter.goal }
  expect(goal({ selectedPlaceId: 'at-new', placeOf })).toBe('at-missed')
  const [with_, without] = [look(painter, miss, 1, { selectedPlaceId: 'at-new', placeOf }), look(painter, miss, 1, { selectedPlaceId: 'at-other', placeOf })], between = spotOf(1.55)
  expect([shows(with_, between, ['ffc02e', 'fffce0'], 5), shows(without, between, ['ffc02e', 'fffce0'], 5)]).toEqual([true, false])
  // Not for a hub that is short of nobody, nor to a town that the map does not know or that is behind the globe.
  expect(goal({ selectedPlaceId: 'at-other', placeOf })).toBeNull()
  expect(goal({ selectedPlaceId: 'at-new' })).toBeNull()
  expect(goal({ selectedPlaceId: 'at-new', placeOf: () => ({ at: { lat: 0, lon: 150 }, houses: null, picture: 0 }) })).toBeNull()
})

it('lights up that town faintly when a hub joins that reaches nobody', () => {
  const painter = new SkellyNetPainter(), { lasts } = planJoin(miss, 'new')!
  painter.join('new')
  look(painter, miss, 0, { placeOf })
  expect(everything(look(painter, miss, 2.2, { placeOf }))).not.toBe(everything(look(new SkellyNetPainter(), miss, 2.2, { selectedPlaceId: 'at-new', placeOf })))
  expect([...painter.naming]).toEqual(['at-new', 'at-missed'])
  look(painter, miss, lasts + 0.1, { placeOf })
  expect(painter.joining).toBe(false)
})

it('shows ranks only from where there is room for them, over the houses and once for each picture', () => {
  const ranks = (s: number) => { const painter = new SkellyNetPainter(), { ctx, seen } = screenOf(WIDE, HIGH), eye = { ...EYE, s }; look(painter, near, 0, { eye }); painter.draw(ctx, { vp, eye, sheetAt: null, network: near, project: at => projectPoint(vp, eye, null, at), selectedPlaceId: null, clock: 0, still: false, globeGrain: 1 }); const before = everything(seen); painter.drawOver(ctx); const after = everything(seen); painter.drawOver(ctx); return [before === after, after === everything(seen)] }
  expect(ranks(EYE.s)).toEqual([false, true])
  expect(ranks(0.8)).toEqual([true, true])
})

it('makes one golden shape of towns that lie close together, from as far off as one sees their lights', () => {
  const gold = ['ffcc4a'], twins = netOf([hubAt('one', 0), hubAt('other', 1.2)])
  /** What there is in the middle between two towns, and above the first of them, from so far off. */
  const seen = (s: number, net = twins) => { const eye = { ...EYE, s }, picture = look(new SkellyNetPainter(), net, 0, { eye }), [one, other] = [spotOf(0, eye), spotOf(1.2, eye)]; return [shows(picture, { x: (one.x + other.x) / 2, y: one.y }, gold, 1), shows(picture, { x: one.x, y: one.y - 11 }, gold, 6)] }
  const whole = vp.fit
  expect(seen(whole)).toEqual([false, true])
  // On a marble there is nothing but its colors.
  expect(seen(whole * 0.27)).toEqual([false, false])
  // Farther apart each of them has its own.
  const far = { ...EYE, s: whole }, apart = look(new SkellyNetPainter(), netOf([hubAt('one', -14), hubAt('other', 14)]), 0, { eye: far })
  expect([-14, 14, 0].map(lon => { const { x, y } = spotOf(lon, far); return shows(apart, { x, y: y - 11 }, gold, 6) })).toEqual([true, true, false])
})

it('stays with a town that the map has moved out of the way of another', () => {
  const alone = netOf([hubAt('one', 0)]), moved = (id: string) => id === 'at-one' ? { at: { lat: 0, lon: 5 }, houses: null, picture: 0 } : null
  const [there, here] = [look(new SkellyNetPainter(), alone, 0, { placeOf: moved }), look(new SkellyNetPainter(), alone)]
  const at = (seen: PixelPaper, lon: number) => { const { x, y } = spotOf(lon); return shows(seen, { x, y: y - 11 }, ['ffcc4a'], 6) }
  expect([[at(here, 0), at(here, 5)], [at(there, 0), at(there, 5)]]).toEqual([[true, false], [false, true]])
})

it('marks no village that is to be seen as it is', () => {
  const marked = (sign?: number) => {
    const painter = new SkellyNetPainter(), { ctx, seen } = screenOf(WIDE, HIGH), before = () => { const { x, y } = spotOf(3); return shows(seen, { x, y: y - 14 }, ['5a3d58'], 9) }
    painter.draw(ctx, { vp, eye: EYE, sheetAt: null, network: near, project: at => projectPoint(vp, EYE, null, at), selectedPlaceId: null, clock: 0, still: false, globeGrain: 1, placeOf: id => id === 'at-far' ? { at: { lat: 0, lon: 3 }, houses: null, picture: 0, sign } : null })
    painter.drawOver(ctx)
    return before()
  }
  expect([marked(), marked(1), marked(0)]).toEqual([true, true, false])
})

it('goes on the way down into a village, before its pixels are blocks there', () => {
  // Towns stand at the lower edge of their tile, and so do the lines between them.
  const strongest = (times: number) => { const seen = look(new SkellyNetPainter(), near, 0, { eye: { lat: -0.07, lon: 1, s: closest(vp) * times } }); return Math.max(...Array.from({ length: HIGH }, (_, y) => seen.at(WIDE / 2, y)[3])) }
  expect([strongest(1), strongest(1.7), strongest(4)]).toEqual([255, 0, 0])
  expect(strongest(1.4)).toBeGreaterThan(60)
  expect(strongest(1.4)).toBeLessThan(195)
})

it('draws nothing where nobody is on the network, and gives its room back', () => {
  const painter = new SkellyNetPainter(), empty = everything(screenOf(WIDE, HIGH).seen)
  expect(everything(look(painter, null))).toBe(empty)
  expect(everything(look(painter, netOf([])))).toBe(empty)
  expect(painter.bytes).toBe(0)
  const full = everything(look(painter, near))
  expect(full).not.toBe(empty)
  expect(painter.bytes).toBeGreaterThan(WIDE * HIGH * 4)
  painter.rest()
  expect(painter.bytes).toBe(0)
  expect(everything(look(painter, near))).toBe(full)
})
