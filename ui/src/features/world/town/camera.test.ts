import { describe, expect, it } from 'vitest'
import { aim, aimRoom, glide, lensAt, reflected, repeated, roomZooms, villageZooms, within, type Lens } from './camera'

const world = { width: 640, height: 480 }
/** Screens in device pixels, with how many of them make a CSS pixel. */
const SCREENS = { desktop: [1400, 800, 1], phone: [448 * 2.25, 850 * 2.25, 2.25], tablet: [800, 1280, 1], wide: [3440, 1300, 1], tiny: [340, 480, 1] } as const
const usual = ([width, height, ratio]: readonly [number, number, number]): Lens => lensAt({ width, height }, villageZooms({ width, height }, world, ratio).usual)

describe('the village camera', () => {
  it.each(Object.entries(SCREENS))('rests on whole pixels on a %s screen, and can go closer and farther off', (_, [width, height, ratio]) => {
    const { least, usual, most } = villageZooms({ width, height }, world, ratio)
    for (const zoom of [least, usual, most]) expect(Number.isInteger(zoom)).toBe(true)
    expect(least).toBeLessThanOrEqual(usual)
    expect(most).toBe(usual + 3)
    // Somebody is 24 pixels tall, and can still be made out from farthest away.
    expect((24 * least) / ratio).toBeGreaterThanOrEqual(20)
  })

  it('shows the whole height of a village on a phone, and as good as its width', () => {
    const [width, height, ratio] = SCREENS.phone
    const lens = lensAt({ width, height }, villageZooms({ width, height }, world, ratio).least)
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

  /** Which part of a picture this wide shows at a place in the village. */
  const shown = (at: number, size: number, band?: number) => {
    const { start, length, at: from, flipped } = reflected(at - 7, 20, size, band).find(stretch => stretch.start <= at && at < stretch.start + stretch.length)!
    return flipped ? from + length - 1 - (at - start) : from + at - start
  }

  it('sees the ground go on past the edge as its mirror image', () => {
    expect([-3, -2, -1, 0, 1, 2].map(at => shown(at, 100))).toEqual([2, 1, 0, 0, 1, 2])
    expect([98, 99, 100, 101].map(at => shown(at, 100))).toEqual([98, 99, 99, 98])
    // Wholly inside, it is one piece of the picture as it is.
    expect(reflected(10, 50, 100)).toEqual([{ start: 10, length: 50, at: 10, flipped: false }])
  })

  it('sees only what is near the edge again, however far it looks', () => {
    const far = Array.from({ length: 400 }, (_, step) => step)
    expect(Math.max(...far.map(step => shown(-1 - step, 100, 16)))).toBe(15)
    expect(Math.min(...far.map(step => shown(100 + step, 100, 16)))).toBe(84)
    // Back and forth, so that no step is ever a jump.
    for (const step of far.slice(1)) for (const at of [-step, 99 + step]) expect(Math.abs(shown(at, 100, 16) - shown(at - 1, 100, 16))).toBeLessThanOrEqual(1)
    // Without a gap, and nothing twice.
    for (const from of [-90, -16, 3, 84, 100, 131]) {
      const pieces = reflected(from, 60, 100, 16)
      expect(pieces[0].start).toBe(from)
      pieces.forEach((piece, nth) => expect(piece.start + piece.length).toBe(pieces[nth + 1]?.start ?? from + 60))
    }
  })

  it('sees waves go on with the other end of their picture, a little farther along', () => {
    expect(repeated(10, 50, 100)).toEqual([{ start: 10, length: 50, at: 10, flipped: false }])
    expect(repeated(-30, 160, 100)).toEqual([{ start: -30, length: 30, at: 70, flipped: false }, { start: 0, length: 100, at: 0, flipped: false }, { start: 100, length: 30, at: 0, flipped: false }])
    expect(repeated(0, 100, 100, 30)).toEqual([{ start: 0, length: 30, at: 70, flipped: false }, { start: 30, length: 70, at: 0, flipped: false }])
    expect(repeated(5, -20, 100)).toEqual([])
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
