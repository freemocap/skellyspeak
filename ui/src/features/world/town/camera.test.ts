import { describe, expect, it } from 'vitest'
import { COMPANY, aim, aimRoom, fitLens, fitRoom, glide, reflected } from './camera'

const world = { width: 640, height: 480 }

describe('the village camera', () => {
  it.each([[1400, 800], [375 * 3, 700 * 3], [800, 1280], [3440, 1300], [340, 480]])('covers a %i by %i screen with whole pixels', (width, height) => {
    const lens = fitLens({ width, height }, world)
    expect(Number.isInteger(lens.zoom)).toBe(true)
    expect(lens.width).toBeLessThanOrEqual(world.width)
    expect(lens.height).toBeLessThanOrEqual(world.height)
  })

  it('stops at the edge of the village', () => {
    const lens = fitLens({ width: 1400, height: 800 }, world)
    expect(aim(lens, world, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    const corner = aim(lens, world, { x: 640, y: 480 })
    expect(corner.x + lens.width).toBeCloseTo(world.width)
    expect(corner.y + lens.height).toBeCloseTo(world.height)
  })

  it('lifts the subject clear of a panel over the bottom of the screen', () => {
    const lens = fitLens({ width: 1400, height: 800 }, world)
    const target = { x: 320, y: 300 }
    const open = target.y - aim(lens, world, target).y
    const covered = target.y - aim(lens, world, target, { left: 0, right: 0, bottom: 90 }).y
    expect(covered).toBeLessThan(open)
    expect(covered).toBeLessThan(lens.height - 90)
  })

  it('looks past the edge only when a panel would hide the subject', () => {
    const phone = fitLens({ width: 390 * 3, height: 700 * 3 }, world)
    const low = { x: 320, y: 460 }
    expect(aim(phone, world, low).y).toBeCloseTo(world.height - phone.height)
    const lifted = aim(phone, world, low, { left: 0, right: 0, bottom: phone.height / 2 }).y
    expect(lifted).toBeGreaterThan(world.height - phone.height)
    expect(low.y - lifted).toBeLessThan(phone.height / 2)
    const high = { x: 320, y: 60 }
    expect(aim(phone, world, high, { left: 0, right: 0, bottom: phone.height / 2 }).y).toBe(0)
  })

  it('keeps the subject in the open half beside a panel on either side', () => {
    const lens = fitLens({ width: 1400, height: 800 }, world)
    for (const x of [30, 320, 610]) {
      const target = { x, y: 240 }
      const besideRight = target.x - aim(lens, world, target, { left: 0, right: 120, bottom: 0 }).x
      const besideLeft = target.x - aim(lens, world, target, { left: 120, right: 0, bottom: 0 }).x
      expect(besideRight).toBeLessThan(lens.width - 120)
      expect(besideLeft).toBeGreaterThan(120)
    }
  })

  it('has two people who are talking near the middle of what is left, even in a corner of the village', () => {
    const [desktop, phone] = [fitLens({ width: 1180, height: 760 }, world), fitLens({ width: 390 * 3, height: 780 * 3 }, world)]
    for (const [lens, covered] of [[desktop, { left: 0, right: desktop.width * 0.4, bottom: 0 }], [phone, { left: 0, right: 0, bottom: phone.height * 0.6 }]] as const)
      for (const target of [{ x: 12, y: 24 }, { x: 320, y: 240 }, { x: 628, y: 470 }]) {
        const { x, y } = aim(lens, world, target, covered, COMPANY)
        const free = { width: lens.width - covered.right, height: lens.height - covered.bottom }
        for (const share of [(target.x - x) / free.width, (target.y - y) / free.height]) { expect(share).toBeGreaterThan(0.3); expect(share).toBeLessThan(0.7) }
      }
  })

  it('sees the ground go on past the edge as its mirror image', () => {
    /** The column of a picture this wide that shows at a place in the village. */
    const shown = (at: number, size: number) => {
      const { start, length, at: from, flipped } = reflected(at - 7, 20, size).find(stretch => stretch.start <= at && at < stretch.start + stretch.length)!
      return flipped ? from + length - 1 - (at - start) : from + at - start
    }
    expect([-3, -2, -1, 0, 1, 2].map(at => shown(at, 100))).toEqual([2, 1, 0, 0, 1, 2])
    expect([98, 99, 100, 101].map(at => shown(at, 100))).toEqual([98, 99, 99, 98])
    // Wholly inside, it is one piece of the picture as it is.
    expect(reflected(10, 50, 100)).toEqual([{ start: 10, length: 50, at: 10, flipped: false }])
  })

  it('settles in the same place at any frame rate', () => {
    let smooth = { x: 0, y: 0 }
    let choppy = { x: 0, y: 0 }
    for (let frame = 0; frame < 60; frame += 1) smooth = glide(smooth, { x: 100, y: 40 }, 1 / 60)
    for (let frame = 0; frame < 15; frame += 1) choppy = glide(choppy, { x: 100, y: 40 }, 1 / 15)
    expect(smooth.x).toBeCloseTo(choppy.x, 6)
    expect(smooth.x).toBeGreaterThan(98)
  })
})

describe('a room', () => {
  const ROOM = { width: 240, height: 176 }

  it('is shown whole, in the middle of whatever is free', () => {
    const lens = fitRoom({ width: 1600, height: 900 }, ROOM)
    expect(lens.width).toBeGreaterThan(ROOM.width)
    expect(lens.height).toBeGreaterThan(ROOM.height)
    const eye = aimRoom(lens, ROOM, { x: 10, y: 10 })
    expect(eye.x + lens.width / 2).toBeCloseTo(ROOM.width / 2)
    expect(eye.y + lens.height / 2).toBeCloseTo(ROOM.height / 2)
  })

  it('comes closer on a narrow screen, and goes no farther than its walls', () => {
    const lens = fitRoom({ width: 780, height: 1600 }, ROOM)
    expect(lens.width).toBeLessThan(ROOM.width)
    expect(aimRoom(lens, ROOM, { x: 0, y: 90 }).x).toBeCloseTo(0)
    expect(aimRoom(lens, ROOM, { x: 240, y: 90 }).x).toBeCloseTo(ROOM.width - lens.width)
  })

  it('keeps whoever is looked at clear of a window that covers part of it', () => {
    const lens = fitRoom({ width: 1300, height: 800 }, ROOM)
    const covered = { left: 0, right: lens.width * 0.65, bottom: 0 }
    const eye = aimRoom(lens, ROOM, { x: 120, y: 90 }, covered)
    expect(120 - eye.x).toBeCloseTo((lens.width - covered.right) / 2)
  })
})
