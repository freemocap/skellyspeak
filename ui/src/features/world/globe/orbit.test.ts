import { describe, expect, it } from 'vitest'
import { NOTHING_COVERED } from '../covered'
import { LEAN, REST, approach, fitStage, nearestTurn, newOrbit, over, steady } from './orbit'
import { project } from './ornaments'

describe('turning the globe', () => {
  it('takes the short way round, and never jumps back across the date line', () => {
    expect(nearestTurn(170, -170)).toBe(190)
    expect(nearestTurn(-170, 170)).toBe(-190)
    expect(nearestTurn(725, 10)).toBe(730)
    for (let from = -900; from <= 900; from += 37) for (let to = -180; to <= 180; to += 29) {
      const there = nearestTurn(from, to)
      expect(Math.abs(there - from)).toBeLessThanOrEqual(180)
      expect((((there - to) % 360) + 360) % 360).toBeCloseTo(0, 6)
    }
  })

  it('stops short of the poles, where the map would spin on the spot', () => {
    expect(steady(89)).toBe(68)
    expect(steady(-89)).toBe(-58)
    expect(steady(12)).toBe(12)
  })
})

describe('a flight', () => {
  const goal = { ...newOrbit(40, 100, LEAN.place), dx: 30, dy: -12 }
  const fly = (rate: number, frame: number) => {
    const orbit = newOrbit(-10, 0)
    const speed = { ...REST }
    const path = [{ ...orbit }]
    while (approach(orbit, speed, goal, rate, frame) && path.length < 2000) path.push({ ...orbit })
    return { orbit, path }
  }

  it('lands exactly, without ever swinging past', () => {
    const { orbit, path } = fly(4, 1 / 60)
    expect(orbit).toEqual(goal)
    expect(path.length / 60).toBeLessThan(4)
    for (const [index, { lat, lon, close }] of path.entries()) {
      expect(lat).toBeLessThanOrEqual(goal.lat)
      expect(lon).toBeLessThanOrEqual(goal.lon)
      expect(close).toBeLessThanOrEqual(goal.close)
      if (index > 0) expect(lon).toBeGreaterThanOrEqual(path[index - 1].lon)
    }
  })

  it('sets off gently instead of lurching', () => {
    const { path } = fly(4, 1 / 60)
    const stride = path.slice(1).map((orbit, index) => orbit.lon - path[index].lon)
    expect(stride[0]).toBeLessThan(Math.max(...stride) / 4)
  })

  it('looks the same on a slow screen as on a fast one', () => {
    const at = (frame: number) => fly(4, frame).path[Math.round(0.5 / frame)]
    expect(at(1 / 120).lon).toBeCloseTo(at(1 / 30).lon, 1)
  })

  it('can be sent elsewhere halfway without a jerk', () => {
    const orbit = newOrbit(0, 0)
    const speed = { ...REST }
    for (let frame = 0; frame < 20; frame += 1) approach(orbit, speed, goal, 4, 1 / 60)
    const [before, pace] = [orbit.lon, speed.lon / 60]
    approach(orbit, speed, newOrbit(0, -80), 4, 1 / 60)
    // It slows down before it turns round.
    expect(orbit.lon - before).toBeLessThan(pace)
    expect(orbit.lon - before).toBeGreaterThan(pace / 2)
  })
})

describe.each([
  ['a desktop window', { width: 1280, height: 744 }, 1, 60, 170],
  ['a small phone', { width: 360, height: 640 }, 3, 56, 150],
  ['a phone on its side', { width: 740, height: 360 }, 2, 48, 120],
  ['a large monitor', { width: 2560, height: 1300 }, 1.5, 60, 170],
])('the globe in %s', (_, scene, ratio, head, foot) => {
  const stage = fitStage(scene, ratio, head, foot)
  const css = stage.zoom / ratio

  it('is drawn in whole pixels and fits between what runs along the top and the foot', () => {
    expect(Number.isInteger(stage.zoom)).toBe(true)
    expect(stage.width * css).toBeGreaterThanOrEqual(scene.width)
    expect(stage.radius * 2 * css).toBeLessThanOrEqual(scene.width)
    expect(stage.cx * css).toBeCloseTo(scene.width / 2, 6)
    expect((stage.cy - stage.radius) * css).toBeGreaterThan(head - 14)
    expect((stage.cy + stage.radius) * css).toBeLessThan(scene.height - foot + 14)
  })

  it.each([
    ['beside a panel', { ...NOTHING_COVERED, right: scene.width * 0.4 }],
    ['above a tray', { ...NOTHING_COVERED, bottom: scene.height * 0.6 }],
  ])('hangs over a place so that it shows %s', (_, covered) => {
    const place = { lat: 17, lon: -96 }
    const orbit = over(place, newOrbit(20, 100), LEAN.place, covered, stage, ratio)
    const spot = project(place.lat, place.lon, { lat: orbit.lat, lon: orbit.lon, radius: stage.radius * orbit.close, cx: stage.cx + orbit.dx, cy: stage.cy + orbit.dy })
    expect(spot.x * css).toBeCloseTo((scene.width - covered.right) / 2, -1)
    if (covered.bottom > 0) expect(spot.y * css).toBeCloseTo((scene.height - covered.bottom) / 2, -1)
    expect(spot.depth).toBeCloseTo(1, 6)
  })
})
