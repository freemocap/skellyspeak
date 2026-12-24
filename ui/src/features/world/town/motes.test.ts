import { describe, expect, it } from 'vitest'
import { drift, stayAround, type Mote, type MoteKind } from './motes'

const mote = (kind: MoteKind, over: Partial<Mote> = {}): Mote => ({ kind, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, twist: 0.3, ...over })

describe('drifting things', () => {
  it('lets sparks fall, smoke rise and finished things go', () => {
    let motes = [mote('spark', { vy: -40, life: 2 }), mote('smoke', { vy: -9, life: 5 }), mote('puff', { life: 0.2 })]
    for (let frame = 0; frame < 60; frame += 1) motes = drift(motes, 1 / 60)
    expect(motes.map(entry => entry.kind)).toEqual(['spark', 'smoke'])
    expect(motes[0].vy).toBeGreaterThan(0)
    expect(motes[1].y).toBeLessThan(-4)
  })

  it('brings weather back in from the other side as the view moves', () => {
    const view = { x: 100, y: 50, width: 200, height: 120 }
    const flake = mote('snow', { x: 90000, y: -4000 })
    stayAround(flake, view)
    expect(flake.x).toBeGreaterThanOrEqual(view.x - 24)
    expect(flake.x).toBeLessThanOrEqual(view.x + view.width + 24)
    expect(flake.y).toBeGreaterThanOrEqual(view.y - 24)
    expect(flake.y).toBeLessThanOrEqual(view.y + view.height + 24)
  })
})
