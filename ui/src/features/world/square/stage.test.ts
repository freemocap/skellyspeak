// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { worldCatalog } from '../../../../tests/fixtures/world'
import type { Speaker, SquarePersonView, SquareThing } from '../../../generated/contracts'
import { countedResources } from '../../../platform/diagnostics/resources'
import type { Spot } from './scene'
import { createSquare, type Square } from './stage'

const DESK = { width: 1280, height: 640 }, PHONE = { width: 412, height: 600 }
const [region] = worldCatalog.regions.regions, resident = region.residents[0]
const WHO: Speaker = { npcId: 'somebody', name: resident.name, romanizedName: null, look: resident.look, town: region.label, voice: '' }
const HOLDS: readonly (SquareThing | null)[] = ['cat', 'umbrella', null, 'balloon', 'guitar', 'parrot', 'cup', 'book', null, 'clock', 'cake', 'flowers', 'ball']
const people = HOLDS.map((holds, seed): SquarePersonView => ({
  look: { ...resident.look, headwear: 'none', top: (['red', 'cobalt', 'white'] as const)[seed % 3], cut: seed % 2 ? 'short' : 'long', skirt: seed % 2 === 0 }, mustache: false, earrings: false, tie: false, flower: false, holds, seed,
}))
const THERE = [0, 1, 2, 3, 4, 5]

const open: Square[] = []
let spots: readonly Spot[] = [], bubble: { x: number; y: number } | null = null, told = 0
function square(size: { width: number; height: number }, { still = false, night = false } = {}) {
  const canvas = layOut(document.createElement('canvas'), size)
  const stage = createSquare(canvas, { look: region.look, seed: 3, night }, { still, byHand: true, onSpots: all => { spots = all; told += 1 }, onBubble: at => { bubble = at } })
  open.push(stage)
  return { stage, canvas }
}
/** So many seconds go by, and whoever waits for something is told of it. */
async function pass(stage: Square, seconds: number): Promise<void> { for (let left = seconds; left > 1e-6; left -= 1 / 30) { stage.step(1 / 30); await Promise.resolve() } }
/** How long it takes until something is done. */
async function lasts(stage: Square, done: Promise<void>, most = 8): Promise<number> {
  let over = false
  void done.then(() => { over = true })
  for (let time = 0; time < most; time += 1 / 30) { await pass(stage, 1 / 30); await Promise.resolve(); if (over) return time }
  throw new Error(`Nothing came of it in ${most} seconds.`)
}
const persons = () => spots.map(({ person }) => person)
const held = () => countedResources().find(({ name }) => name === 'square')

beforeEach(() => { spots = []; bubble = null; told = 0 })
afterEach(() => { for (const stage of open.splice(0)) stage.dispose(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the picture of the square', () => {
  beforeEach(() => { recordCanvases() })

  it('has the crowd come in, and tells where each of them can be pressed once they stand there', async () => {
    const { stage } = square(DESK), gathered = stage.gather(people, THERE)
    await pass(stage, 0.5)
    expect(persons().length).toBeLessThan(THERE.length)
    expect(await lasts(stage, gathered)).toBeLessThan(2.4)
    expect(persons()).toEqual(THERE)
    for (const { x, y, width, height } of spots) {
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
      expect(x).toBeGreaterThanOrEqual(-8); expect(x + width).toBeLessThanOrEqual(DESK.width + 8); expect(y).toBeGreaterThanOrEqual(0); expect(y + height).toBeLessThanOrEqual(DESK.height)
    }
  })

  it('tells where the mouth of whoever speaks is only while they stand there', async () => {
    const { stage } = square(DESK)
    await lasts(stage, stage.gather(people, THERE))
    const arrived = stage.arrive(WHO)
    expect(bubble).toBeNull()
    expect(await lasts(stage, arrived)).toBeLessThan(1.2)
    expect(bubble!.x).toBeLessThan(DESK.width / 4); expect(bubble!.y).toBeGreaterThan(DESK.height / 2)
    const before = told
    stage.speak(true); await pass(stage, 1); stage.speak(false); await pass(stage, 1)
    // Whatever they do there is nothing to be told of.
    expect(told).toBe(before)
  })

  it('crosses out whoever is not the one, and has them back afterward', async () => {
    const { stage } = square(PHONE)
    await lasts(stage, stage.gather(people, THERE))
    stage.wrong(2)
    expect(persons()).toEqual([0, 1, 3, 4, 5])
    await pass(stage, 2)
    stage.wrong(4); await pass(stage, 2)
    expect(persons()).toEqual([0, 1, 3, 5])
    stage.clear()
    expect(persons()).toEqual(THERE)
  })

  it('has two who have found each other go off together, and somebody else in that place', async () => {
    const { stage } = square(DESK)
    await lasts(stage, stage.gather(people, THERE)); await lasts(stage, stage.arrive(WHO))
    const place = spots.find(({ person }) => person === 4)!
    stage.wave(4); await pass(stage, 1); stage.wave(null)
    const took = await lasts(stage, stage.found(4, 9))
    expect(took).toBeGreaterThan(0.9); expect(took).toBeLessThan(1.7)
    expect(bubble).toBeNull(); expect(persons()).not.toContain(4)
    // The next one can come up while others are still on their way.
    await lasts(stage, stage.arrive(WHO)); await pass(stage, 1.5)
    expect(bubble).not.toBeNull()
    expect(spots.find(({ person }) => person === 9)).toEqual({ ...place, person: 9 })
    await lasts(stage, stage.found(9, null))
    await pass(stage, 1)
    expect(persons()).toEqual([0, 1, 2, 3, 5])
  })

  it('keeps everybody where they belong when it gets another size in the middle of a round', async () => {
    const { stage, canvas } = square(DESK)
    await lasts(stage, stage.gather(people, THERE)); await lasts(stage, stage.arrive(WHO))
    const order = () => [...spots].sort((one, other) => one.y - other.y || one.x - other.x).map(({ person }) => person), before = order()
    layOut(canvas, { width: 900, height: 500 }); stage.resize()
    expect(order()).toEqual(before); expect(bubble!.y).toBeLessThan(500)
    // Upright there are other rows, and still everybody has one of their own.
    const found = stage.found(1, 7)
    layOut(canvas, PHONE); stage.resize()
    expect(spots.every(({ x, width }) => x > -8 && x + width < PHONE.width + 8)).toBe(true)
    await lasts(stage, found); await pass(stage, 2)
    expect(persons()).toEqual([0, 2, 3, 4, 5, 7])
  })

  it('has everybody cheer, and lets passers-by come and go before and after a round', async () => {
    const { stage, canvas } = square(PHONE, { night: true })
    stage.stroll(); await pass(stage, 12)
    // Nobody of them is anybody that could be pressed.
    expect(spots).toEqual([])
    await lasts(stage, stage.gather(people, THERE))
    stage.point(3); await pass(stage, 0.5); stage.point(null)
    stage.cheer(true); await pass(stage, 5); stage.cheer(false); await pass(stage, 5)
    expect(persons()).toEqual(THERE)
    stage.stroll(); await pass(stage, 3)
    expect(spots).toEqual([])
    expect(canvas.width).toBeGreaterThan(100)
  })

  it('counts what it takes, and gives all of it back', async () => {
    const { stage } = square(PHONE)
    await lasts(stage, stage.gather(people, THERE)); await pass(stage, 6)
    const { items, bytes } = held()!
    expect(items).toBe(1); expect(bytes).toBeGreaterThan(400_000); expect(bytes).toBeLessThan(9_000_000)
    open.splice(0); stage.dispose()
    expect(held()).toBeUndefined()
  })

  it('leaves nobody waiting when nobody looks at it any more, or when it is over', async () => {
    const { stage } = square(DESK), done = vi.fn()
    void stage.gather(people, THERE).then(done)
    await pass(stage, 0.2)
    stage.setActive(false); await Promise.resolve()
    expect(done).toHaveBeenCalledOnce(); expect(persons()).toEqual(THERE)
    await stage.arrive(WHO)
    expect(bubble).not.toBeNull()
    stage.setActive(true)
    void stage.found(3, 8).then(done)
    open.splice(0); stage.dispose(); await Promise.resolve()
    expect(done).toHaveBeenCalledTimes(2)
  })
})

/** Everything happens at once, because nothing may move or because nothing can be drawn. */
describe.each([['still', true], ['without a canvas', false]] as const)('the picture of the square, %s', (_, still) => {
  beforeEach(() => { if (still) recordCanvases(); else vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

  it('has everybody where they belong at once', async () => {
    const { stage } = square(DESK, { still })
    stage.stroll()
    await stage.gather(people, THERE)
    expect(persons()).toEqual(THERE)
    await stage.arrive(WHO)
    expect(bubble).not.toBeNull()
    stage.speak(true); stage.speak(false); stage.wrong(5)
    expect(persons()).toEqual([0, 1, 2, 3, 4])
    stage.wave(1); await stage.found(1, 6)
    expect(bubble).toBeNull(); stage.clear()
    expect(persons()).toEqual([0, 2, 3, 4, 5, 6])
    stage.cheer(true); stage.point(3)
    expect(stage.purse().y).toBeGreaterThan(0)
  })
})
