import { describe, expect, it } from 'vitest'
import { TILE, canStand, layTown } from './town'
import { advance, headingFor, nearestStand, newWalker, sendTo, standAt, steer, strideFrame, tileAt } from './walker'

const map = layTown({
  setting: 'crossroads', seed: 7,
  slots: [
    { slotId: 'square', archetypeId: 'plaza', x: 0.5, y: 0.52, tier: 1 },
    { slotId: 'shop', archetypeId: 'shop', x: 0.25, y: 0.36, tier: 1 },
    { slotId: 'home', archetypeId: 'home', x: 0.76, y: 0.34, tier: 2 },
  ],
})
const door = map.plots[1].door

describe('walking about a village', () => {
  it('goes from the road into the village and up to a door without crossing anything solid', () => {
    const walker = newWalker(map.arrival, 80)
    expect(sendTo(map, walker, door)).toBe(true)
    let steps = 0
    while (advance(walker, 1 / 60)) {
      const at = tileAt(walker)
      expect(canStand(map, at.x, at.y), `standing on ${at.x},${at.y}`).toBe(true)
      expect((steps += 1)).toBeLessThan(3000)
    }
    expect(walker).toMatchObject(standAt(door))
    expect(strideFrame(walker)).toBe(0)
  })

  it('covers the same ground whatever the frame rate', () => {
    const smooth = newWalker(map.arrival, 80)
    const choppy = newWalker(map.arrival, 80)
    sendTo(map, smooth, map.plaza)
    sendTo(map, choppy, map.plaza)
    for (let frame = 0; frame < 120; frame += 1) advance(smooth, 1 / 120)
    for (let frame = 0; frame < 20; frame += 1) advance(choppy, 1 / 20)
    expect(smooth.x).toBeCloseTo(choppy.x, 5)
    expect(smooth.y).toBeCloseTo(choppy.y, 5)
  })

  it('stops beside something solid that was asked for', () => {
    const wall = { x: door.x, y: door.y - 1 }
    expect(canStand(map, wall.x, wall.y)).toBe(false)
    const stand = nearestStand(map, wall)
    expect(stand && canStand(map, stand.x, stand.y)).toBe(true)
    expect(Math.hypot((stand?.x ?? 99) - wall.x, (stand?.y ?? 99) - wall.y)).toBeLessThanOrEqual(1.5)
  })

  it('slides along a wall instead of sticking to it or passing through', () => {
    const walker = newWalker(door, 80)
    const start = { x: walker.x, y: walker.y }
    for (let frame = 0; frame < 12; frame += 1) steer(map, walker, 1, -1, 1 / 60)
    expect(walker.x).toBeGreaterThan(start.x + 5)
    expect(Math.floor((walker.y - 3) / TILE)).toBe(door.y)
  })

  it('keeps its heading on a diagonal and turns when the direction is clear', () => {
    expect(headingFor(1, 1, 'down')).toBe('down')
    expect(headingFor(1, 1, 'right')).toBe('right')
    expect(headingFor(1, 1, 'left')).not.toBe('left')
    expect(headingFor(-3, 1, 'down')).toBe('left')
    expect(headingFor(0, 0, 'up')).toBe('up')
  })
})
