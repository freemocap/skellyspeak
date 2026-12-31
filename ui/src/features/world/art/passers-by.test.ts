import { describe, expect, it } from 'vitest'
import type { PersonLook, SquarePersonView } from '../../../generated/contracts'
import { AROUND, FRAME, THINGS, habitOf, holding, spareHand } from './holding'
import { CLEAR, channels, type Color, type Ramp } from './palette'
import { BUST, bust, hairOf, passerBy, shirtOf, villager, whole, type Face } from './passers-by'
import type { Sprite } from './pixels'
import { PORTRAIT_SIZE, portrait } from './portraits'
import { WAVES, raised, seeking } from './waving'

const SHIRTS = ['red', 'cobalt', 'leaf', 'gold', 'white', 'charcoal', 'violet', 'pink'] as const, HAIR = ['black', 'teak', 'gold', 'orange', 'grey'] as const, CUTS = ['short', 'long', 'bob', 'bun', 'curly', 'braids'] as const
const LOOK: PersonLook = { skin: 'tan', hair: 'teak', cut: 'short', headwear: 'none', top: 'cobalt', bottom: 'rose', skirt: false, apron: null, beard: false, glasses: false }
const somebody = (look: Partial<PersonLook> = {}, more: Partial<SquarePersonView> = {}): SquarePersonView =>
  ({ look: { ...LOOK, ...look }, mustache: false, earrings: false, tie: false, flower: false, holds: null, seed: 7, ...more })

/** How many pixels are not the same. */
const unlike = (one: Sprite, other: Sprite) => one.data.reduce((sum, tone, n) => sum + Number(tone !== other.data[n]), 0)
/** How many pixels have one of the tones that most of something is painted with. */
const painted = ({ data }: Sprite, tones: Ramp) => { const own = new Set<Color>(tones.slice(1)); return data.reduce((sum, tone) => sum + Number(own.has(tone)), 0) }
const apart = (one: Color, other: Color) => { const [a, b] = [channels(one), channels(other)]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }

describe('somebody in the crowd', () => {
  const plain = passerBy(somebody())

  it.each([
    ['another shirt', somebody({ top: 'red' }), 250], ['other hair', somebody({ hair: 'gold' }), 250], ['long hair', somebody({ cut: 'long' }), 250], ['curls', somebody({ cut: 'curly' }), 400], ['a bun', somebody({ cut: 'bun' }), 150],
    ['braids', somebody({ cut: 'braids' }), 200], ['a straw hat', somebody({ headwear: 'straw' }), 500], ['a cap', somebody({ headwear: 'cap' }), 350], ['a headscarf', somebody({ headwear: 'scarf' }), 600], ['glasses', somebody({ glasses: true }), 45],
    ['a beard', somebody({ beard: true }), 150], ['a mustache', somebody({}, { mustache: true }), 40], ['earrings', somebody({}, { earrings: true }), 60], ['a tie', somebody({}, { tie: true }), 90], ['a flower', somebody({}, { flower: true }), 120],
  ])('is seen to have %s', (_, other, least) => {
    const picture = passerBy(other)
    expect([picture.width, picture.height]).toEqual([PORTRAIT_SIZE, PORTRAIT_SIZE])
    expect(unlike(plain, picture)).toBeGreaterThan(least)
  })

  it.each(THINGS)('holds a %s, and one sees the color of the shirt beside it', holds => {
    for (const top of SHIRTS) {
      const picture = passerBy(somebody({ top }, { holds }))
      expect(unlike(passerBy(somebody({ top })), picture), top).toBeGreaterThan(120)
      expect(painted(picture, shirtOf(top)), top).toBeGreaterThan(110)
    }
  })

  it.each(THINGS)('holds a %s, and hides nothing with it that could be said of the face', holds => {
    const long = somebody({ cut: 'long' })
    // How much of it has to be left, in percent: one of two earrings is enough, and a beard goes on above whatever is held before it.
    for (const [name, own, without, least] of [
      ['a mustache', somebody({}, { mustache: true }), somebody(), 60], ['glasses', somebody({ glasses: true }), somebody(), 95], ['a flower', { ...long, flower: true }, long, 95],
      ['earrings', { ...long, earrings: true }, long, 50], ['a beard', somebody({ beard: true }), somebody(), 34], ['braids', somebody({ cut: 'braids' }), somebody(), 40], ['a low bun', somebody({ cut: 'bun', headwear: 'cap' }), somebody({ headwear: 'cap' }), 60],
    ] as const) {
      const [before, plain, now] = [bust({ ...own, holds }), bust({ ...without, holds }), whole({ ...own, holds })], where = (n: number) => (Math.floor(n / PORTRAIT_SIZE) + AROUND.top) * FRAME.width + n % PORTRAIT_SIZE + AROUND.left
      const all = [...before.data.keys()].filter(n => n < PORTRAIT_SIZE ** 2 && before.data[n] !== plain.data[n] && before.data[n] !== CLEAR)
      expect(all.filter(n => now.data[where(n)] === before.data[n]).length / all.length * 100, name).toBeGreaterThanOrEqual(least)
    }
  })

  it('has each thing look like no other one', () => {
    const all = THINGS.map(thing => holding(thing, LOOK, shirtOf('cobalt')).before)
    for (const [nth, one] of all.entries()) for (const [other, thing] of all.slice(nth + 1).entries()) expect(unlike(one, thing), `${THINGS[nth]} and ${THINGS[nth + 1 + other]}`).toBeGreaterThan(350)
  })

  it('shows what color the hair is under any hat, and what is done with it', () => {
    for (const headwear of ['straw', 'cap'] as const) {
      const [short, ...others] = CUTS.map(cut => passerBy(somebody({ headwear, cut })))
      for (const hair of HAIR) for (const cut of CUTS) expect(painted(passerBy(somebody({ headwear, cut, hair })), hairOf(hair)), `${hair} ${cut}, ${headwear}`).toBeGreaterThan(50)
      for (const [nth, other] of others.entries()) expect(unlike(short, other), `${CUTS[nth + 1]}, ${headwear}`).toBeGreaterThan(90)
    }
  })

  it('leaves the shirt to be seen under a headscarf', () => {
    for (const top of SHIRTS) expect(painted(bust(somebody({ headwear: 'scarf', top })), shirtOf(top)), top).toBeGreaterThan(300)
  })

  // Black and brown, or red and pink, go by one name in many languages, and still nobody should have to ask which it is.
  it.each([['shirts', SHIRTS.map(paint => [paint, shirtOf(paint)[4]] as const), 70], ['heads of hair', HAIR.map(paint => [paint, hairOf(paint)[3]] as const), 70]] as const)('has %s that cannot be mistaken for one another', (_, all, least) => {
    for (const [nth, [name, tone]] of all.entries()) for (const [other, own] of all.slice(nth + 1)) expect(apart(tone, own), `${name} and ${other}`).toBeGreaterThan(least)
  })

  it('has a tie in another color than the shirt, also under a beard', () => {
    for (const top of SHIRTS) for (const beard of [false, true]) expect(unlike(passerBy(somebody({ top, beard })), passerBy(somebody({ top, beard }, { tie: true }))), top).toBeGreaterThan(70)
  })

  it('looks about, blinks, speaks, and closes the eyes for joy', () => {
    const FACES: Record<string, Face> = {
      calm: { mouth: 'closed', blink: false }, left: { mouth: 'closed', blink: false, look: -1 }, right: { mouth: 'closed', blink: false, look: 1 }, blinks: { mouth: 'closed', blink: true },
      speaks: { mouth: 'open', blink: false }, laughs: { mouth: 'wide', blink: false, glad: true }, glad: { mouth: 'closed', blink: false, glad: true }, sorry: { mouth: 'closed', blink: false, sorry: true },
    }
    for (const person of [somebody(), somebody({ glasses: true, skirt: true, skin: 'deep' })]) {
      const all = Object.entries(FACES).map(([name, face]) => [name, bust(person, face)] as const)
      for (const [nth, [name, one]] of all.entries()) for (const [other, face] of all.slice(nth + 1)) expect(unlike(one, face), `${name} and ${other}`).toBeGreaterThan(3)
    }
  })

  it('has clothes that go on where only a hop shows them', () => {
    const { data, width, height } = bust(somebody())
    expect([width, height]).toEqual([PORTRAIT_SIZE, BUST])
    expect(data.subarray((BUST - 1) * width).filter(tone => tone !== CLEAR).length).toBeGreaterThan(50)
  })
})

it('has a villager look as they do everywhere', () => {
  const art = villager({ ...LOOK, skirt: true }, 3), usual = portrait({ ...LOOK, skirt: true }, { mouth: 'closed', blink: false }, 3, true)
  expect(unlike(usual, { ...art, data: art.data.slice(0, usual.data.length) })).toBe(0)
})

describe('what somebody holds', () => {
  it.each(THINGS)('moves by itself, and is never cut off at the edge of its picture: %s', thing => {
    const { frames, lasts, rests } = habitOf(thing), shirt = shirtOf('gold')
    const pictures = Array.from({ length: frames }, (_, frame) => holding(thing, LOOK, shirt, frame))
    for (const { behind, before } of pictures) for (const art of [behind, before]) {
      if (!art) continue
      expect([art.width, art.height]).toEqual([FRAME.width, FRAME.height])
      const sides = Array.from({ length: art.height }, (_, y) => [art.data[y * art.width], art.data[(y + 1) * art.width - 1]]).flat(), top = [...art.data.subarray(0, art.width)]
      expect([...sides, ...top].every(tone => tone === CLEAR)).toBe(true)
    }
    if (frames > 1) { expect(lasts).toBeGreaterThan(0); expect(rests).toBeGreaterThanOrEqual(0); expect(pictures.some(({ before, behind }) => unlike(before, pictures[0].before) + (behind ? unlike(behind, pictures[0].behind!) : 0) > 0)).toBe(true) }
  })

  it('stays in one hand while the other one waves', () => {
    for (const thing of THINGS) {
      const [both, one] = [null, spareHand(thing)].map(without => holding(thing, LOOK, shirtOf('gold'), 0, without).before)
      expect(painted(one, shirtOf('gold')), thing).toBeLessThanOrEqual(painted(both, shirtOf('gold')))
      expect(one.data.some(tone => tone !== CLEAR), thing).toBe(true)
    }
    const [right, left] = (['right', 'left'] as const).map(side => Array.from({ length: WAVES }, (_, step) => raised(side, shirtOf('white'), shirtOf('red'), step)))
    expect(right.every(({ x, art }) => x + art.width > PORTRAIT_SIZE)).toBe(true); expect(left.every(({ x }) => x < 0)).toBe(true)
    for (let step = 1; step < WAVES; step += 1) expect(unlike(right[step].art, right[step - 1].art)).toBeGreaterThan(100)
    expect(seeking(shirtOf('white'), shirtOf('red')).art.data.some(tone => tone !== CLEAR)).toBe(true)
  })

  it('is in the picture of all of them', () => {
    for (const holds of THINGS) expect(unlike(whole(somebody()), whole(somebody({}, { holds }))), holds).toBeGreaterThan(300)
  })
})
