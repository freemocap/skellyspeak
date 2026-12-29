// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { onSheet } from '../../../domain/world/flat'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { RAMPS } from '../art/palette'
import { babelInks, numbersOf } from './babel-inks'
import { FlatPainter } from './flat-painter'
import { TONES } from './globe-tones'

let shown: Uint32Array
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: ({ data }: ImageData) => { shown = new Uint32Array(data.buffer.slice(0)) },
  } as unknown as null)
})
afterEach(() => { vi.restoreAllMocks() })

/** Land from 30 degrees west to 60 degrees east, and the sea everywhere else. */
const globe: Globe = { width: GW, height: GH, ground: Uint8Array.from({ length: GW * GH }, (_, n) => n % GW > 1000 && n % GW < 1600 ? 4 : 0), relief: new Uint8Array(GW * GH), offshore: new Uint8Array(GW * GH).fill(60), river: new Uint8Array(GW * GH) }
const [WIDTH, MADRID, CAIRO, PACIFIC] = [600, { lat: 40.4, lon: -3.7 }, { lat: 30, lon: 31.2 }, { lat: 0, lon: -140 }] as const
const at = (painter: FlatPainter, spot: At) => { const { x, y } = onSheet(spot); return shown[Math.floor(y * painter.canvas.height) * WIDTH + Math.floor(x * WIDTH)] }
const light = (tone: number) => (tone & 255) + (tone >> 8 & 255) + (tone >> 16 & 255)
function painted(languages: Uint8Array | null, circles: Parameters<FlatPainter['show']>[0] = []) {
  const painter = new FlatPainter(globe)
  painter.lay(WIDTH, languages, babelInks([]))
  painter.show(circles)
  return painter
}

it('has the sea and the land on a sheet with nothing beside its round sides', () => {
  const painter = painted(numbersOf(new Set()))
  expect(painter.canvas.height).toBe(292)
  expect(shown[0]).toBe(0)
  expect(at(painter, PACIFIC)).toBe(TONES[5])
  expect(light(at(painter, MADRID))).toBeLessThan(light(TONES[5]) + 200)
  expect(painter.bytes).toBeGreaterThan(WIDTH * 292 * 4 * 3)
})

it('gives a color only to the languages that are wanted', () => {
  const none = at(painted(numbersOf(new Set())), MADRID), spanish = at(painted(numbersOf(new Set(['es']))), MADRID), arabic = at(painted(numbersOf(new Set(['ar']))), MADRID)
  expect(arabic).toBe(none)
  expect(spanish).not.toBe(none)
  expect(at(painted(null), MADRID)).toBe(spanish)
})

it('is clear around a place with a golden line around it, and covered as before when that is gone', () => {
  const painter = painted(numbersOf(new Set(['es']))), before = at(painter, MADRID), all = shown
  painter.show([{ ...MADRID, reachKm: 700 }])
  expect(light(at(painter, MADRID))).toBeGreaterThan(light(before))
  expect(at(painter, CAIRO)).toBe(all[all.indexOf(at(painter, CAIRO))])
  expect([...shown].filter(tone => tone === RAMPS.gold[4]).length).toBeGreaterThan(30)
  painter.show([])
  expect(shown).toEqual(all)
})

it('shows even the smallest place, and one that lies over the edge of the sheet on both sides of it', () => {
  const painter = painted(null, [{ ...CAIRO, reachKm: 5 }])
  expect(at(painter, CAIRO)).toBe(RAMPS.gold[4])
  painter.show([{ lat: 0, lon: -169, reachKm: 1500 }])
  const row = 146 * WIDTH, golden = [...shown.slice(row, row + WIDTH).entries()].filter(([, tone]) => tone === RAMPS.gold[4]).map(([px]) => px)
  expect(Math.min(...golden)).toBeLessThan(30)
  expect(Math.max(...golden)).toBeGreaterThan(WIDTH - 30)
})
