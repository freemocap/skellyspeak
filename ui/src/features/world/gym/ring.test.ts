// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BAG, RING_CLOTHES } from '../art/boxing'
import { Relief, long, minus, plus, type Spot } from '../art/solid'
import { FLOOR, LANDS, createBoxer, handOf, type Punch } from './boxer'
import { createRing, createRingStage } from './ring'

const PUNCHES = [1, 2, 3, 4, 5, 6] as const
const FRAME = 1 / 60
/** A bag that hangs still, and what came of every fist. */
const MIDDLE: Spot = [0.86, 0.085, 0]
function trained({ still = false }: { still?: boolean } = {}) {
  const landed: { which: Punch; power: number; at: Spot }[] = []
  const boxer = createBoxer({
    still, near: false, loud: () => 0,
    surface: ({ up, around }) => { const side = around * Math.PI / 180, into: Spot = [Math.cos(side), 0, -Math.sin(side)]; return { at: plus([MIDDLE[0], up, 0], into, -BAG.thick), into } },
    lands: (which, power, at) => { landed.push({ which, power, at }) },
  })
  const go = (seconds: number, each: () => void = () => {}) => { for (let left = seconds; left > 1e-6; left -= FRAME) { boxer.step(Math.min(left, FRAME)); each() } }
  go(0.5)
  return { boxer, landed, go }
}

describe('how he boxes', () => {
  it.each(PUNCHES)('throws %i from his guard to the bag, and is back in his guard at once', which => {
    const { boxer, landed, go } = trained(), side = handOf(which), other = side === 'left' ? 'right' : 'left', before = boxer.at
    void boxer.throw(which, 1)
    go(LANDS - 0.02)
    expect(landed).toEqual([])
    go(0.04)
    expect(landed).toHaveLength(1)
    // The front of his fist is on the bag, or a little in it, and the other one has stayed with him.
    expect(long(minus(boxer.at[side], landed[0].at))).toBeLessThan(0.075)
    expect(boxer.at[other][0]).toBeLessThan(landed[0].at[0] - 0.2)
    go(0.8)
    for (const hand of ['left', 'right'] as const) expect(long(minus(boxer.at[hand], before[hand]))).toBeLessThan(0.05)
  })

  it('goes past the bag with a punch of no power, and does not touch it', () => {
    const { boxer, landed, go } = trained()
    void boxer.throw(2, 0)
    go(LANDS + 0.02)
    expect(landed[0].power).toBe(0)
    expect(boxer.at.right[2]).toBeGreaterThan(BAG.thick)
  })

  it('throws a combination in its order, quick and never two at once', async () => {
    const { boxer, landed, go } = trained(), done: Punch[] = [], times: number[] = []
    const thrown = (async () => { for (const which of [1, 2, 3, 6] as const) { await boxer.throw(which, 0.8); done.push(which) } })()
    let clock = 0, seen = 0
    for (let nth = 0; nth < 120; nth += 1) { go(FRAME); clock += FRAME; if (landed.length > seen) { seen = landed.length; times.push(clock) } await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }
    await thrown
    expect(done).toEqual([1, 2, 3, 6])
    expect(landed.map(({ which }) => which)).toEqual([1, 2, 3, 6])
    for (let nth = 1; nth < times.length; nth += 1) { expect(times[nth] - times[nth - 1]).toBeGreaterThan(0.24); expect(times[nth] - times[nth - 1]).toBeLessThan(0.34) }
  })

  it('has three pictures of a punch for whoever does not want to see things move', () => {
    const { boxer, go } = trained({ still: true }), places = new Set<string>()
    void boxer.throw(1, 1)
    go(1.2, () => { places.add(boxer.at.left.map(n => n.toFixed(3)).join(' ')) })
    // In his guard and on the bag, and nothing between them.
    expect(places.size).toBe(2)
  })

  it('stands on the floor whatever he does: his boots are on it', () => {
    const { boxer, go } = trained(), relief = new Relief(230, 190), view = { x: 90, y: 70, scale: 140 }, floor = view.y + FLOOR * view.scale
    /** The lowest row that has anything of his boots in it. */
    const lowest = () => {
      relief.clear(); boxer.lay(relief, view)
      let last = relief.stuff.length - 1
      while (relief.stuff[last] <= RING_CLOTHES + 1) last -= 1
      return Math.floor(last / relief.width) + 1
    }
    const all: number[] = []
    for (const which of PUNCHES) { void boxer.throw(which, 1); go(0.7, () => { all.push(lowest()) }) }
    for (const how of ['wins', 'lost', 'listens', 'speaks'] as const) { boxer.rest(how); go(0.8, () => { all.push(lowest()) }) }
    expect(Math.min(...all)).toBeGreaterThan(floor - 4)
    expect(Math.max(...all)).toBeLessThan(floor + 4)
  })

  it('leaves nobody waiting for a punch that will not come', async () => {
    const { boxer } = trained(), both = Promise.all([boxer.throw(1, 1), boxer.throw(2, 1)])
    boxer.release()
    await expect(both).resolves.toBeDefined()
  })
})

describe('the ring', () => {
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
  afterEach(() => vi.restoreAllMocks())

  it('has nobody wait where nothing can be drawn', async () => {
    const stage = createRingStage(document.createElement('canvas'), 'bag', [], { still: false, loud: () => 0 })
    await stage.punch(2, 1)
    stage.tap(1); stage.listen(true); stage.speak(true); stage.cheer('gold'); stage.resize(); stage.setActive(false)
    expect(stage.bag()).toEqual({ x: expect.any(Number), y: expect.any(Number) })
    stage.dispose()
  })

  it('goes on by hand without a picture as well', () => {
    const ring = createRing(document.createElement('canvas'), 'speed_bag', [], { still: false, loud: () => 0, byHand: true })
    ring.tap(1)
    for (let nth = 0; nth < 30; nth += 1) ring.step(FRAME)
    ring.dispose()
  })
})
