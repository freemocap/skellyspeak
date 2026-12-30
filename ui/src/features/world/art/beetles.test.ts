import { describe, expect, it } from 'vitest'
import { BUILDS, COATS, STANDS, beetle, bodyOf, caseOf, footAt, headOf, neckOf, type BeetleKind, type Look, type Part } from './beetles'
import { DRESSED, FLAPS, butterfly } from './butterflies'
import { king, kingBody, kingHead, type Bearing } from './king'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'

const KINDS = ['walker', 'runner', 'twin', 'gold'] as const, LOOKS: readonly Look[] = ['calm', 'cross', 'wide', 'glad', 'shut', 'proud']
const KING: Bearing = { ...STANDS, look: 'proud', crown: [0, 0] }
const drawnOf = (kind: BeetleKind, seed: number, pose: Partial<Bearing> = {}): Part => kind === 'king' ? king({ ...KING, ...pose })
  : beetle(kind, seed, { ...STANDS, ...pose })
const tones = ({ data }: Sprite) => [...data].join(' ')
const inked = ({ data }: Sprite) => data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
/** The lowest and the highest row that has anything in it, from the ground. */
const reach = ({ art: { width, data }, y }: Part) => {
  const rows = [...data].flatMap((tone, n) => tone === CLEAR ? [] : [Math.floor(n / width) - y])
  return { low: Math.max(...rows), high: Math.min(...rows) }
}

describe.each([...KINDS, 'king'] as const)('a beetle: %s', kind => {
  it('stands on the ground, as high as it is said to be, with its head at the left', () => {
    const { high, up, front } = BUILDS[kind], one = drawnOf(kind, 1), { low, high: top } = reach(one)
    expect(low).toBeGreaterThanOrEqual(0); expect(low).toBeLessThan(5)
    expect(-top).toBeGreaterThan(up + high - 3)
    expect(neckOf(kind, STANDS).x).toBeLessThan(-BUILDS[kind].half)
    // Its head ends where it is said to end, and only its feelers go farther.
    expect(-neckOf(kind, STANDS).x + BUILDS[kind].head).toBeCloseTo(front, -1)
  })

  it('has a picture of its own for each thing that it makes of all this', () => {
    expect(new Set(LOOKS.map(look => tones(drawnOf(kind, 2, { look }).art))).size).toBe(LOOKS.length)
    for (const pose of [{ bites: 1 }, { feelers: -1 }, { gaze: [1, 0] }, { opens: 1 }, { fat: 1 }, { bare: true }, { hangs: true }] as const) {
      expect(tones(drawnOf(kind, 2, pose).art)).not.toBe(tones(drawnOf(kind, 2).art))
    }
    expect(drawnOf(kind, 2, { leans: 3 }).x).toBeGreaterThan(drawnOf(kind, 2).x)
  })

  it('walks: each eighth of a step is another picture', () => {
    expect(new Set(Array.from({ length: 8 }, (_, nth) => tones(drawnOf(kind, 1, { step: nth / 8 }).art))).size).toBeGreaterThan(6)
  })
})

it('leaves its feet where they are as long as they are on the ground', () => {
  const stride = BUILDS.walker.stride
  for (let step = 0; step < 0.58; step += 0.02) {
    const [before, after] = [footAt(step, stride), footAt(step + 0.02, stride)]
    // Its body has gone on by so much, and the foot has gone back by the same.
    expect(after.x - before.x).toBeCloseTo(0.02 * stride)
    expect(after.y).toBe(0)
  }
  expect(Math.max(...Array.from({ length: 20 }, (_, nth) => footAt(nth / 20, stride).y))).toBeGreaterThan(0.9)
})

it('comes in all colors, and its writing goes when it is understood', () => {
  expect(new Set(COATS.map((_, seed) => tones(bodyOf('walker', seed, { ...STANDS, bare: true }).art))).size).toBe(COATS.length)
  for (const seed of [0, 3, 8]) {
    expect(new Set(bodyOf('walker', seed, STANDS).art.data).size).toBeGreaterThan(new Set(bodyOf('walker', seed, { ...STANDS, bare: true }).art.data).size)
  }
})

it('gives pictures without empty edges, held where they were', () => {
  for (const { art, x, y } of [bodyOf('twin', 4, STANDS), headOf('runner', 4, STANDS), kingBody(KING), kingHead(KING)]) {
    const at = (column: number, row: number) => art.data[row * art.width + column] !== CLEAR
    expect(Array.from({ length: art.height }, (_, row) => at(0, row)).some(Boolean)).toBe(true)
    expect(Array.from({ length: art.width }, (_, column) => at(column, 0)).some(Boolean)).toBe(true)
    expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0)
  }
})

it('has a crown on the head of the king until it comes off', () => {
  expect(inked(kingHead(KING).art)).toBeGreaterThan(inked(kingHead({ ...KING, crown: null }).art) + 40)
  expect(BUILDS.king.half).toBeGreaterThan(BUILDS.walker.half * 2)
})

it('has a case that is as large whichever way it lies', () => {
  const sizes = Array.from({ length: 8 }, (_, nth) => inked(caseOf('walker', 1, nth / 8 * Math.PI).art))
  expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.15)
})

describe('a butterfly', () => {
  it('beats its wings, in one dress of several', () => {
    const beat = Array.from({ length: FLAPS }, (_, flap) => tones(butterfly(1, flap)))
    expect(new Set(beat).size).toBeGreaterThan(5)
    expect(new Set(Array.from({ length: DRESSED }, (_, seed) => tones(butterfly(seed, 2)))).size).toBe(DRESSED)
  })
  it('is crumpled at first, and a king is a large one', () => {
    expect(inked(butterfly(1, 3, 1, { opens: 0.25 }))).toBeLessThan(inked(butterfly(1, 3)) * 0.7)
    expect(inked(butterfly(0, 3, 2.8, { king: true }))).toBeGreaterThan(inked(butterfly(0, 3)) * 3.5)
  })
})
