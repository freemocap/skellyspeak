import { describe, expect, it } from 'vitest'
import { aim, fitLens, glide } from './camera'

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

  it('settles in the same place at any frame rate', () => {
    let smooth = { x: 0, y: 0 }
    let choppy = { x: 0, y: 0 }
    for (let frame = 0; frame < 60; frame += 1) smooth = glide(smooth, { x: 100, y: 40 }, 1 / 60)
    for (let frame = 0; frame < 15; frame += 1) choppy = glide(choppy, { x: 100, y: 40 }, 1 / 15)
    expect(smooth.x).toBeCloseTo(choppy.x, 6)
    expect(smooth.x).toBeGreaterThan(98)
  })
})
