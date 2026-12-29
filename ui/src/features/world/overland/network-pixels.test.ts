// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepPixels, screenOf } from '../../../../tests/fixtures/pixel-canvas'
import { color } from '../art/palette'
import { PixelSheet, Way, pave } from './network-pixels'

const [RED, BLUE, EDGE] = [color('ff0000'), color('0000ff'), color('402000')]
beforeEach(keepPixels)
afterEach(() => vi.restoreAllMocks())

/** What is on a sheet, one letter for each pixel. */
function looks(sheet: PixelSheet, width = sheet.width, height = sheet.height): string[] {
  const letters = new Map([[0, '.'], [RED, 'r'], [BLUE, 'b'], [EDGE, 'e']])
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => letters.get(sheet.at(x, y))).join(''))
}
function sheetOf(wide: number, tall: number, grain = 1): PixelSheet { const sheet = new PixelSheet(); sheet.open(wide, tall, { grain, left: 0, top: 0 }); return sheet }

it('paints whole pixels, and only as many as are on the screen', () => {
  const sheet = sheetOf(7, 5)
  sheet.block(3, 2, 3, RED)
  sheet.block(3.9, 2.9, 1, BLUE)
  sheet.box(-4, -4, 5, 5, EDGE)
  sheet.box(6, 4, 100, 100, EDGE)
  expect(looks(sheet)).toEqual(['e......', '..rrr..', '..rbr..', '..rrr..', '......e'])
})

it('is empty again for the next picture, also where the one before was larger', () => {
  const sheet = sheetOf(8, 4)
  sheet.box(0, 0, 8, 4, RED)
  sheet.open(4, 2, { grain: 1, left: 0, top: 0 })
  expect([sheet.width, sheet.height, looks(sheet)]).toEqual([4, 2, ['....', '....']])
  sheet.open(8, 4, { grain: 1, left: 0, top: 0 })
  expect(looks(sheet).join('')).toBe('.'.repeat(32))
})

it('lies over the screen in the pixels of the map, wherever the first of them begins', () => {
  const sheet = new PixelSheet(), { ctx, seen } = screenOf(12, 9)
  sheet.open(12, 9, { grain: 3, left: -1, top: -2 })
  // The screen begins within the first pixel, so there are five across and four down.
  expect([sheet.width, sheet.height]).toEqual([5, 4])
  expect(sheet.on({ x: 5, y: 4 })).toEqual({ x: 2, y: 2 })
  sheet.block(2, 2, 1, RED)
  sheet.lay(ctx)
  const red = (x: number, y: number) => seen.at(x, y)[0] === 255
  expect([red(5, 4), red(7, 6), red(4, 4), red(5, 3), red(8, 6), red(7, 7)]).toEqual([true, true, false, false, false, false])
})

it('leaves a way out where there are gaps, and gives each piece an edge of its own', () => {
  const sheet = sheetOf(12, 3)
  pave(sheet, new Way([{ x: 1, y: 1 }, { x: 11, y: 1 }]), 1, EDGE, step => step % 6 < 2 ? RED : 0)
  expect(looks(sheet)).toEqual(['eeee..eeee..', 'erre..erre..', 'eeee..eeee..'])
})

it('goes only as far as it is asked to, and only where somebody sees it', () => {
  const sheet = sheetOf(20, 10), way = new Way([{ x: -1e6, y: 5 }, { x: 1e6, y: 5 }]), visit = vi.fn()
  way.go(sheet, 2, visit)
  expect(way.steps).toBe(2e6)
  expect(visit.mock.calls.length).toBeLessThan(40)
  expect(visit.mock.calls.length).toBeGreaterThan(19)
  const short = new Way([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }]), steps: number[][] = []
  short.go(sheet, 0, (x, y, step) => steps.push([x, y, step]), 6)
  expect(steps).toEqual([[0, 0, 0], [1, 0, 1], [2, 0, 2], [3, 0, 3], [4, 0, 4], [4, 1, 5]])
  expect([short.at(0), short.at(6), short.at(99)]).toEqual([{ x: 0, y: 0 }, { x: 4, y: 2 }, { x: 4, y: 4 }])
  // One that is nowhere on the screen costs nothing.
  const away = vi.fn()
  new Way([{ x: -50, y: 30 }, { x: 70, y: 30 }]).go(sheet, 2, away)
  expect(away).not.toHaveBeenCalled()
})

it('says how much room it takes, and gives it back', () => {
  const sheet = sheetOf(100, 50), { ctx } = screenOf(100, 50)
  // The pixels, and the canvas that they are laid on the map with.
  expect(sheet.bytes).toBe(100 * 50 * 4 * 2)
  sheet.rest()
  expect(sheet.bytes).toBe(0)
  sheet.lay(ctx)
  sheet.open(10, 10, { grain: 1, left: 0, top: 0 })
  sheet.block(5, 5, 1, RED)
  expect(sheet.at(5, 5)).toBe(RED)
})
