// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { babel } from '../../../domain/world/tongues'
import { babelInks, numbersOf } from './babel-inks'
import { quatFromAt } from '../../../domain/world/quat'
import { FINE, GlobeCells, INSIDE, LEAST, OFFSHORE, RELIEF } from './globe-cells'
import { GlobePainter, angle } from './globe-painter'
import { SCRIPTS, WEAVE, weave } from './globe-weave'
import type { GlobeInPicture } from './weather-painter'

/** Whatever was put onto a canvas last. */
let shown: Uint32Array
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: ({ data }: ImageData) => { shown = new Uint32Array(data.buffer.slice(0)) },
  } as unknown as null)
})
afterEach(() => { vi.restoreAllMocks() })

/** Land and sea in broad stripes, which nobody can turn without seeing it. */
const globe = (() => {
  const all = { width: GW, height: GH, ground: new Uint8Array(GW * GH), relief: new Uint8Array(GW * GH), offshore: new Uint8Array(GW * GH), river: new Uint8Array(GW * GH) } satisfies Globe
  for (let n = 0; n < GW * GH; n += 1) { const stripe = Math.floor((n % GW) / 100) % 3; all.ground[n] = stripe ? 3 + stripe : 0; all.relief[n] = (n * 7) % 256; all.offshore[n] = stripe ? 0 : 1 + n % 50 }
  return all
})()
const [SIZE, RADIUS] = [120, 50]
const seenFrom = (lat: number, lon: number, radius = RADIUS): GlobeInPicture => ({ eye: { lat, lon }, radius, width: SIZE, height: SIZE, cx: SIZE / 2, cy: SIZE / 2 })
function painter() {
  const made = new GlobePainter(globe)
  made.moment = new Date('2026-12-27T12:00:00Z')
  made.lay([{ lat: 10, lon: 20, r: 12, power: 1, flare: 0 }])
  return made
}
const pictureOf = (one: GlobePainter, ...asked: Parameters<GlobePainter['paint']>) => { one.paint(...asked); return shown }

it('is there as a whole at once, and stands still without being painted again', () => {
  const one = painter(), look = vi.spyOn(one as unknown as { look: () => void }, 'look'), first = pictureOf(one, seenFrom(10, 20, 600), 0, 0.5)
  expect(one.unfinished).toBe(false)
  expect(look).toHaveBeenCalledTimes(2)
  expect(pictureOf(one, seenFrom(10, 20, 600), 0, 0.5)).toEqual(first)
  expect(look).toHaveBeenCalledTimes(2)
  // What moves by itself does so all the same: the golden line around what is free.
  const later = pictureOf(one, seenFrom(10, 20, 600), 1.3, 0.5), other = [...later].filter((tone, n) => tone !== first[n]).length
  expect(look).toHaveBeenCalledTimes(2)
  expect(other).toBeGreaterThan(10)
  expect(other).toBeLessThan(first.length / 10)
})

it.each([['turned', seenFrom(12, 60)], ['tipped', seenFrom(-50, 20)], ['closer', seenFrom(10, 20, 400)], ['very close', seenFrom(10, 20, 3000)]])('is as good as a whole picture after two when it was %s', (_, to) => {
  const whole = pictureOf(painter(), to, 0, 0.5, true), one = painter()
  one.paint(seenFrom(10, 20), 0, 0.5)
  const half = pictureOf(one, to, 0, 0.5)
  expect(one.unfinished).toBe(true)
  // Every second pixel is there already, as on a chessboard.
  for (const side of [0, 1]) {
    const same = Array.from(half, (tone, n) => ((n % SIZE) + Math.floor(n / SIZE)) % 2 === side ? tone === whole[n] : null).filter(one => one !== null)
    if (same.every(Boolean)) { expect(half).not.toEqual(whole); break }
    expect(side).toBe(0)
  }
  expect(pictureOf(one, to, 0, 0.5)).toEqual(whole)
  expect(one.unfinished).toBe(false)
})

it('shows what lies there: the sea is blue, brambles are dark, and what is free is neither', () => {
  const one = painter(), tones = (lat: number, lon: number) => { const n = SIZE / 2 * SIZE + SIZE / 2, seen = pictureOf(one, seenFrom(lat, lon, 2000), 0, 0, true)[n]; return [seen & 255, seen >> 8 & 255, seen >> 16 & 255] }
  // The first stripe of the sea begins at 180° west, and there is one at every 45 degrees.
  const [red, , blue] = tones(-40, 5)
  expect(blue).toBeGreaterThan(red + 60)
  expect(Math.max(...tones(-40, 22))).toBeLessThan(150)
  expect(Math.max(...tones(10, 20))).toBeGreaterThan(150)
})

it('knows where there is water, by what it paints', () => {
  const one = painter(), paintsWater = (lat: number, lon: number) => { const seen = pictureOf(one, seenFrom(lat, lon, 2000), 0, 0, true)[SIZE / 2 * SIZE + SIZE / 2]; return (seen >> 16 & 255) > (seen & 255) + 60 }
  // There are stripes of 15 degrees, and every third one is the sea.
  for (const lon of [2, 6, 13, 17, 22, 40, 50]) expect(one.isWater({ lat: -40, lon }), `at ${lon} degrees`).toBe(paintsWater(-40, lon))
  expect([2, 6, 13, 17, 22, 40, 50].map(lon => one.isWater({ lat: -40, lon }))).toEqual([true, true, true, false, false, false, true])
  // An island in the middle of it, which is only known from close by.
  const [width, height] = [200, 100], land = Uint8Array.from({ length: width * height }, (_, n) => n % width >= 90 && n % width < 110 ? 255 : 0)
  one.coast = { window: { west: 2, north: -35, across: 0.05, down: 0.1, width, height }, land }
  for (const lon of [6, 6.8, 7, 7.2, 8]) expect(one.isWater({ lat: -40, lon }), `at ${lon} degrees`).toBe(paintsWater(-40, lon))
  expect(one.isWater({ lat: -40, lon: 7 })).toBe(false)
  expect(one.isWater({ lat: -40, lon: 6 })).toBe(true)
  // Beyond that part of the globe the cells are asked again.
  expect(one.isWater({ lat: -40, lon: 22 })).toBe(false)
  expect(one.isWater({ lat: 20, lon: 7 })).toBe(true)
})

it('knows the way to a point nearly as well as mathematics does', () => {
  for (let nth = 0; nth <= 1000; nth += 1) expect(Math.abs(angle(nth / 1000) - Math.atan(nth / 1000))).toBeLessThan(1.2e-5)
})

it('keeps all that there is to know about a cell in one number, and forgets what was cleared before', () => {
  const { cells, lay } = Object.assign(new GlobeCells(globe), {}), made = new GlobeCells(globe)
  expect(cells).toHaveLength(GW * GH)
  expect(lay).toBeTypeOf('function')
  const inside = (lat: number, lon: number) => (made.cells[cellAt(lat, lon)] >>> INSIDE) / FINE + LEAST
  for (const n of [0, 1234567, GW * GH - 1]) expect([made.cells[n] & 15, made.cells[n] >>> RELIEF & 255, made.cells[n] >>> OFFSHORE & 255]).toEqual([globe.ground[n], globe.relief[n], globe.offshore[n]])
  expect(inside(48, 2)).toBe(LEAST)
  made.lay([{ lat: 48, lon: 2, r: 20, power: 1, flare: 0 }])
  expect(inside(48, 2)).toBeGreaterThan(5)
  made.lay([{ lat: -20, lon: 100, r: 20, power: 1, flare: 0 }])
  expect(inside(48, 2)).toBe(LEAST)
  expect(made.cells[cellAt(48, 2)] & 15).toBe(globe.ground[cellAt(48, 2)])
})

it('has brambles that are calm from far off: mostly dark land, with curls and letters of every color on it', () => {
  const much = Array.from({ length: 4 + SCRIPTS }, () => 0)
  for (const tone of weave) much[tone] += 1 / WEAVE ** 2
  expect(much[0] + much[1]).toBeGreaterThan(0.85)
  for (const tone of much) expect(tone).toBeGreaterThan(0.0008)
})

it('gives a color to the languages that are wanted, and leaves the land of the others as it is', () => {
  const one = painter(), all = babel().codes.length + 1, seen = (among: Uint8Array | null) => { one.shown = among; return pictureOf(one, seenFrom(30, 25, 300), 0, 0, true) }
  one.babel = babelInks([])
  const [every, none, arabic] = [seen(null), seen(new Uint8Array(all)), seen(numbersOf(new Set(['ar'])))]
  const colored = (picture: Uint32Array) => picture.reduce((sum, tone, n) => sum + Number(tone !== none[n]), 0)
  expect(colored(arabic)).toBeGreaterThan(500)
  expect(colored(every)).toBeGreaterThan(colored(arabic))
  expect(seen(numbersOf(new Set(['mi'])))).toEqual(none)
})

it('paints cleanly over both poles and repaints when rolled in place', () => {
  const one = painter()
  const north = pictureOf(one, { ...seenFrom(90, 0), eye: { lat: 90, lon: 0, q: quatFromAt(90, 0) } }, 0, 0, true)
  const south = pictureOf(one, { ...seenFrom(-90, 0), eye: { lat: -90, lon: 0, q: quatFromAt(-90, 0) } }, 0, 0, true)
  const upright = pictureOf(one, { ...seenFrom(10, 20), eye: { lat: 10, lon: 20, q: quatFromAt(10, 20, 0) } }, 0, 0, true)
  const rolled = pictureOf(one, { ...seenFrom(10, 20), eye: { lat: 10, lon: 20, q: quatFromAt(10, 20, Math.PI / 2) } }, 0, 0, true)
  const center = (SIZE / 2) * SIZE + (SIZE / 2)
  expect(north[center] >>> 24).toBe(255)
  expect(south[center] >>> 24).toBe(255)
  expect(rolled).not.toEqual(upright)
})
