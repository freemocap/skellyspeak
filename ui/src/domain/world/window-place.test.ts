import { describe, expect, it } from 'vitest'
import { boxOf, EDGES, hiddenBy, moved, placeOf, pulled, standing, type Box } from './window-place'

const DESKTOP: Box = { left: 14, top: 72, width: 1152, height: 690 }
const PHONE: Box = { left: 0, top: 0, width: 390, height: 780 }
const inside = (box: Box, space: Box) => box.left >= space.left - 0.01 && box.top >= space.top - 0.01 && box.left + box.width <= space.left + space.width + 0.01 && box.top + box.height <= space.top + space.height + 0.01

describe('where the window stands by itself', () => {
  it('is the main thing on screen, with a slice of the village beside it', () => {
    const box = standing(DESKTOP)
    expect(box.width / DESKTOP.width).toBeGreaterThan(0.6)
    expect(box.width / DESKTOP.width).toBeLessThan(0.75)
    expect(box).toMatchObject({ top: DESKTOP.top, height: DESKTOP.height })
    expect(box.left + box.width).toBe(DESKTOP.left + DESKTOP.width)
    expect(standing(DESKTOP, true).left).toBe(DESKTOP.left)
  })

  it('takes a phone\'s whole screen but for a strip of the village', () => {
    const box = standing(PHONE)
    expect(box).toMatchObject({ top: 0, height: PHONE.height })
    expect(box.left + box.width).toBe(PHONE.width)
    expect(box.width / PHONE.width).toBeGreaterThan(0.8)
    expect(hiddenBy(box, PHONE)).toEqual({ left: 0, right: box.width, bottom: 0, strip: true })
    expect(standing(PHONE, true)).toMatchObject({ left: 0, width: box.width })
  })

  it.each([[320, 300], [500, 200], [3400, 1300]])('fits a space of %i by %i', (width, height) => {
    const space = { left: 5, top: 9, width, height }
    expect(inside(standing(space), space)).toBe(true)
  })
})

describe('moving it by hand', () => {
  const box: Box = { left: 300, top: 150, width: 600, height: 500 }

  it('carries it as far as the edge', () => {
    expect(moved(box, 40, -30, DESKTOP)).toEqual({ left: 340, top: 120, width: 600, height: 500 })
    for (const [x, y] of [[-5000, 0], [5000, 0], [0, -5000], [0, 5000]]) {
      const there = moved(box, x, y, DESKTOP)
      expect(inside(there, DESKTOP)).toBe(true)
      expect(there).toMatchObject({ width: 600, height: 500 })
    }
  })

  it.each(EDGES)('is pulled at %s without its other sides moving', edge => {
    for (const [x, y] of [[25, 35], [-25, -35], [-4000, -4000], [4000, 4000]]) {
      const now = pulled(box, edge, x, y, DESKTOP)
      expect(inside(now, DESKTOP), `${x},${y}`).toBe(true)
      expect(now.width).toBeGreaterThanOrEqual(360)
      expect(now.height).toBeGreaterThanOrEqual(330)
      if (!edge.includes('w')) expect(now.left).toBe(box.left)
      if (!edge.includes('n')) expect(now.top).toBe(box.top)
      if (!edge.includes('e')) expect(now.left + now.width).toBe(box.left + box.width)
      if (!edge.includes('s')) expect(now.top + now.height).toBe(box.top + box.height)
    }
  })

  it('is remembered in shares, so it keeps its place in a window of another size', () => {
    const place = placeOf(box, DESKTOP)
    const back = boxOf(place, DESKTOP)
    for (const side of ['left', 'top', 'width', 'height'] as const) expect(back[side]).toBeCloseTo(box[side])
    const small = { left: 14, top: 72, width: 800, height: 420 }
    expect(inside(boxOf(place, small), small)).toBe(true)
  })
})

it('leaves those who are talking the roomiest part of the village', () => {
  const view = { left: 0, top: 0, width: 1180, height: 776 }
  expect(hiddenBy({ left: 406, top: 72, width: 760, height: 690 }, view)).toEqual({ left: 0, right: 774, bottom: 0, strip: false })
  expect(hiddenBy({ left: 14, top: 72, width: 760, height: 690 }, view)).toEqual({ left: 774, right: 0, bottom: 0, strip: false })
  expect(hiddenBy({ left: 9, top: 300, width: 1160, height: 460 }, view)).toEqual({ left: 0, right: 0, bottom: 476, strip: false })
  expect(hiddenBy({ left: 80, top: 72, width: 1086, height: 690 }, view)).toEqual({ left: 0, right: 1100, bottom: 0, strip: true })
  // Spread over all of it, there is nothing to make room in.
  expect(hiddenBy({ left: 14, top: 72, width: 1152, height: 690 }, view)).toEqual({ left: 0, right: 0, bottom: 0, strip: false })
})
