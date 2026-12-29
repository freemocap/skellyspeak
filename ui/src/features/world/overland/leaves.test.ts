// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { recordCanvases } from '../../../../tests/fixtures/canvas'
import { LPX, type Leaf, type LeafAsk } from './leaf'
import { Leaves } from './leaves'
import { LEAF, pageAt } from './page'

const at = pageAt(0, 0), beside = pageAt(0, 1)
const blank = (): Leaf => ({ pixels: new Uint32Array(LPX * LPX), wet: new Uint8Array((LPX / 16) ** 2) })
/** What has been asked for, in that order, and how to answer it. */
let asked: { x: number; y: number; answer: (leaf: Leaf | null) => void }[]
let signs: (x: number, y: number) => string
const arrived = vi.fn()
const open = (kept?: ConstructorParameters<typeof Leaves>[3]) => new Leaves(
  (_, { x, y }) => new Promise(answer => { asked.push({ x, y, answer }) }),
  (_, x, y): LeafAsk & { sign: string } => ({ x, y, discs: [], places: [], sign: signs(x, y) }),
  arrived, kept)
const settle = async () => { for (let nth = 0; nth < 4; nth += 1) await Promise.resolve() }
/** Goes on asking and answering until all of it is there. */
async function fill(leaves: Leaves, middle = { x: 40, y: 40 }, across = 10, down = 6): Promise<string[]> {
  const all: string[] = []
  for (let turn = 0; turn < 40; turn += 1) {
    leaves.want(at, middle, across, down)
    if (asked.length === 0) return all
    for (const { x, y, answer } of asked.splice(0)) { all.push(`${x},${y}`); answer(blank()) }
    await settle()
  }
  throw new Error('It never ends.')
}

beforeEach(() => { recordCanvases(); asked = []; signs = () => 'as it was'; arrived.mockReset() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('asks for whatever is around where somebody is heading, the nearest first and never for many at once', async () => {
  const leaves = open()
  leaves.want(at, { x: 44, y: 44 }, 20, 12)
  expect(asked).toHaveLength(2)
  expect(asked[0]).toMatchObject({ x: 40, y: 40 })
  // They turn around: what comes next is around the new spot.
  asked[0].answer(blank())
  await settle()
  leaves.want(at, { x: 100, y: 44 }, 20, 12)
  expect(asked[2]).toMatchObject({ x: 96, y: 40 })
})

it('has all of it in the end, and says so', async () => {
  const leaves = open()
  expect(leaves.covers(at, 31, 35, 49, 45)).toBe(false)
  const all = await fill(leaves)
  expect(new Set(all).size).toBe(all.length)
  expect(arrived).toHaveBeenCalledTimes(all.length)
  // It comes softly, and until then the page shows through.
  expect(leaves.covers(at, 31, 35, 49, 45)).toBe(false)
  leaves.tick(1, false)
  expect(leaves.covers(at, 31, 35, 49, 45)).toBe(true)
  expect(leaves.moving).toBe(false)
  expect(leaves.bytes).toBeGreaterThanOrEqual(all.length * LPX * LPX * 4)
})

it('is one leaf for every page that it lies on', async () => {
  const leaves = open()
  await fill(leaves, { x: 60, y: 40 })
  leaves.tick(1, false)
  const shift = beside.from - at.from
  expect(leaves.covers(beside, 60 - shift - 8, 36, 60 - shift + 8, 44)).toBe(true)
})

it('paints anew only where the land has changed, over what was there', async () => {
  const leaves = open(), first = await fill(leaves)
  leaves.tick(1, false)
  signs = x => x === 40 ? 'free now' : 'as it was'
  leaves.again()
  const second = await fill(leaves)
  expect(second.length).toBeGreaterThan(0)
  expect(second.length).toBeLessThan(first.length)
  expect(second.every(key => key.startsWith('40,'))).toBe(true)
  // Nobody sees a hole while the new one comes.
  expect(leaves.covers(at, 31, 35, 49, 45)).toBe(true)
  leaves.tick(0.1, false)
  expect(leaves.moving).toBe(true)
  leaves.anew()
  expect((await fill(leaves)).length).toBe(first.length)
})

it('asks again for one that did not come', async () => {
  const leaves = open()
  leaves.want(at, { x: 44, y: 44 }, 3, 3)
  asked.splice(0).forEach(({ answer }) => answer(null))
  await settle()
  expect(arrived).not.toHaveBeenCalled()
  leaves.want(at, { x: 44, y: 44 }, 3, 3)
  expect(asked.length).toBeGreaterThan(0)
})

it('lets go of the ones that nobody has looked at for the longest', async () => {
  const leaves = open()
  await fill(leaves, { x: 20, y: 20 })
  leaves.tick(1, false)
  for (const x of [60, 90, 120, 150]) { await fill(leaves, { x, y: 90 }); leaves.tick(1, false) }
  expect(leaves.covers(at, 142, 86, 158, 94)).toBe(true)
  expect(leaves.covers(at, 12, 16, 28, 24)).toBe(false)
  expect(leaves.bytes).toBeLessThan(26 * LPX * LPX * 4 * 1.01)
})

it('hands some of them over to the next map, which has them at once', async () => {
  const first = open()
  await fill(first)
  first.tick(1, false)
  const kept = first.give(8), next = open(kept)
  expect(kept.size).toBe(8)
  expect(next.bytes).toBeGreaterThan(0)
  // What comes for the old one after that is not wanted any more.
  const before = arrived.mock.calls.length
  first.want(at, { x: 100, y: 100 }, 8, 8)
  expect(asked).toHaveLength(0)
  expect(arrived.mock.calls.length).toBe(before)
})

it('is drawn in its own pixels, wherever the view is', async () => {
  const canvases = recordCanvases(), leaves = open()
  await fill(leaves)
  leaves.tick(1, false)
  const canvas = Object.assign(document.createElement('canvas'), { width: 700, height: 500 })
  const strokes = canvases.during(canvas, () => leaves.draw(canvas.getContext('2d')!, at, 40 * 64 - 100, 40 * 64 - 50, 700, 500, null))
  expect(strokes.find(({ x, y }) => x === 100 && y === 50)).toMatchObject({ width: LPX, height: LPX, alpha: 1 })
  expect(strokes.every(({ x, y }) => (x - 100) % (LEAF * 64) === 0 && (y - 50) % (LEAF * 64) === 0)).toBe(true)
})
