import { describe, expect, it } from 'vitest'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { aim, aimRoom, firstSight, glide, lensAt, lookUp, onLand, roomZooms, villageZooms, within, type Lens } from './camera'

const world = { width: 640, height: 480 }
/** The village lies in the middle of the country around it. */
const land = { left: (640 - COUNTRY.width * TILE) / 2, top: (480 - COUNTRY.height * TILE) / 2, width: COUNTRY.width * TILE, height: COUNTRY.height * TILE }
/** Screens in device pixels, with how many of them make a CSS pixel. */
const SCREENS = { desktop: [1400, 800, 1], phone: [448 * 2.25, 850 * 2.25, 2.25], tablet: [800, 1280, 1], wide: [3440, 1300, 1], tiny: [340, 480, 1] } as const
const usual = ([width, height, ratio]: readonly [number, number, number]): Lens => lensAt({ width, height }, villageZooms({ width, height }, world, land, ratio).usual)

describe('the village camera', () => {
  it.each(Object.entries(SCREENS))('rests on whole pixels on a %s screen, and can go closer and farther off', (_, [width, height, ratio]) => {
    const { least, usual, most } = villageZooms({ width, height }, world, land, ratio)
    for (const zoom of [least, usual, most]) expect(Number.isInteger(zoom)).toBe(true)
    expect(least).toBeLessThanOrEqual(usual)
    expect(most).toBe(usual + 3)
    // Somebody is 24 pixels tall, and can still be made out from farthest away.
    expect((24 * least) / ratio).toBeGreaterThanOrEqual(20)
  })

  it('shows the whole height of a village on a phone, and as good as its width', () => {
    const [width, height, ratio] = SCREENS.phone
    const lens = lensAt({ width, height }, villageZooms({ width, height }, world, land, ratio).least)
    expect(lens.height).toBeGreaterThan(world.height)
    expect(lens.width).toBeGreaterThan(world.width * 0.75)
  })

  it.each(Object.entries(SCREENS))('has whoever it follows in the middle of a %s screen, wherever they stand', (_, screen) => {
    const lens = usual(screen)
    for (const target of [{ x: 0, y: 0 }, { x: 320, y: 470 }, { x: 640, y: 480 }]) {
      const corner = aim(lens, target)
      expect(target.x - corner.x).toBeCloseTo(lens.width / 2)
      expect(target.y - corner.y).toBeCloseTo(lens.height / 2)
    }
  })

  it.each([['beside a panel', { left: 0, right: 120, bottom: 0 }], ['beside one on the other side', { left: 120, right: 0, bottom: 0 }], ['above one', { left: 0, right: 0, bottom: 90 }]])('has them in the middle of what is free %s', (_, covered) => {
    const lens = usual(SCREENS.desktop)
    for (const target of [{ x: 30, y: 20 }, { x: 610, y: 470 }]) {
      const corner = aim(lens, target, covered)
      expect(target.x - corner.x).toBeCloseTo((covered.left + lens.width - covered.right) / 2)
      expect(target.y - corner.y).toBeCloseTo((lens.height - covered.bottom) / 2)
    }
  })

  it('has two people who are talking a little lower, under what they say', () => {
    const lens = usual(SCREENS.phone), covered = { left: 0, right: 0, bottom: lens.height * 0.6 }
    const share = (480 - aim(lens, { x: 320, y: 480 }, covered, true).y) / (lens.height - covered.bottom)
    expect(share).toBeGreaterThan(0.55)
    expect(share).toBeLessThan(0.7)
  })

  it('can be moved by hand until any point of the village is in the middle, and no farther', () => {
    for (const screen of Object.values(SCREENS)) for (const covered of [{ left: 0, right: 0, bottom: 0 }, { left: 0, right: 0, bottom: 60 }]) {
      const lens = usual(screen), middle = { x: lens.width / 2, y: (lens.height - covered.bottom) / 2 }
      const first = within({ x: -9999, y: -9999 }, lens, world, covered), last = within({ x: 9999, y: 9999 }, lens, world, covered)
      expect(first.x + middle.x).toBeCloseTo(0); expect(first.y + middle.y).toBeCloseTo(0)
      expect(last.x + middle.x).toBeCloseTo(world.width); expect(last.y + middle.y).toBeCloseTo(world.height)
      const anywhere = aim(lens, { x: 123, y: 456 }, covered), kept = within(anywhere, lens, world, covered)
      expect(kept.x).toBeCloseTo(anywhere.x); expect(kept.y).toBeCloseTo(anywhere.y)
    }
  })

  it.each(Object.entries(SCREENS))('never looks past the country around a village on a %s screen', (_, [width, height, ratio]) => {
    const { least, usual, most } = villageZooms({ width, height }, world, land, ratio)
    for (const zoom of [least, usual, most]) {
      const lens = lensAt({ width, height }, zoom)
      expect(lens.width).toBeLessThanOrEqual(land.width)
      expect(lens.height).toBeLessThanOrEqual(land.height)
      for (const at of [{ x: -9999, y: -9999 }, { x: 9999, y: 9999 }, { x: 0, y: 480 }]) {
        const { x, y } = onLand(aim(lens, at), lens, land)
        expect(x).toBeGreaterThanOrEqual(land.left)
        expect(y).toBeGreaterThanOrEqual(land.top)
        expect(x + lens.width).toBeLessThanOrEqual(land.left + land.width + 1e-6)
        expect(y + lens.height).toBeLessThanOrEqual(land.top + land.height + 1e-6)
      }
    }
  })

  it.each(Object.entries(SCREENS))('says beforehand what is seen first on a %s screen', (_, [width, height, ratio]) => {
    const look = { x: 320, y: 470 }, sight = firstSight({ width, height }, ratio, world, land, look), lens = usual([width, height, ratio])
    expect(sight.zoom).toBeCloseTo(lens.zoom / ratio)
    const corner = onLand(aim(lens, look), lens, land)
    expect(sight.x - lens.width / 2).toBeCloseTo(corner.x)
    expect(sight.y - lens.height / 2).toBeCloseTo(corner.y)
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

describe('something that rises behind a place', () => {
  const peak = { x: 300, y: 200, tall: 230 }
  it('is in view with whoever stands before it, wherever the screen has room for both', () => {
    for (const [width, height, ratio] of Object.values(SCREENS)) {
      const { usual, least, most } = villageZooms({ width, height }, world, land, ratio, peak), lens = lensAt({ width, height }, usual)
      expect(Number.isInteger(usual)).toBe(true)
      expect(least).toBeLessThanOrEqual(usual); expect(most).toBeGreaterThan(usual)
      if (lens.height < peak.tall + 96) continue
      const visitor = { x: 300, y: 260 }, { y } = aim(lens, lookUp(visitor, lens, peak))
      expect(y).toBeLessThanOrEqual(peak.y - peak.tall)
      expect(y + lens.height).toBeGreaterThan(visitor.y + 20)
    }
  })
  it('is looked at less and less by whoever walks away from it, and without a jump', () => {
    const lens = lensAt({ width: 1400, height: 800 }, 2), ups = Array.from({ length: 90 }, (_, n) => { const target = { x: 300, y: 210 + n * 4 }; return target.y - lookUp(target, lens, peak).y })
    expect(ups[0]).toBeGreaterThan(40)
    expect(ups.at(-1)).toBe(0)
    for (let n = 1; n < ups.length; n += 1) expect(Math.abs(ups[n] - ups[n - 1])).toBeLessThan(8)
  })
  it('changes nothing where there is none', () => { expect(lookUp({ x: 5, y: 9 }, lensAt({ width: 900, height: 700 }, 2), null)).toEqual({ x: 5, y: 9 }) })
})

describe('a room', () => {
  const ROOM = { width: 240, height: 176 }
  const roomLens = (width: number, height: number) => lensAt({ width, height }, roomZooms({ width, height }, ROOM).usual)

  it('is shown whole, in the middle of whatever is free', () => {
    const lens = roomLens(1600, 900)
    expect(lens.width).toBeGreaterThan(ROOM.width)
    expect(lens.height).toBeGreaterThan(ROOM.height)
    const eye = aimRoom(lens, ROOM, { x: 10, y: 10 })
    expect(eye.x + lens.width / 2).toBeCloseTo(ROOM.width / 2)
    expect(eye.y + lens.height / 2).toBeCloseTo(ROOM.height / 2)
  })

  it('comes closer on a narrow screen, and goes no farther than its walls', () => {
    const lens = roomLens(780, 1600)
    expect(lens.width).toBeLessThan(ROOM.width)
    expect(aimRoom(lens, ROOM, { x: 0, y: 90 }).x).toBeCloseTo(0)
    expect(aimRoom(lens, ROOM, { x: 240, y: 90 }).x).toBeCloseTo(ROOM.width - lens.width)
    // All of it can be seen from farther off.
    expect(780 / roomZooms({ width: 780, height: 1600 }, ROOM).least).toBeGreaterThan(ROOM.width)
  })

  it('keeps whoever is looked at clear of a window that covers part of it', () => {
    const lens = roomLens(1300, 800)
    const covered = { left: 0, right: lens.width * 0.65, bottom: 0 }
    const eye = aimRoom(lens, ROOM, { x: 120, y: 90 }, covered)
    expect(120 - eye.x).toBeCloseTo((lens.width - covered.right) / 2)
  })
})
