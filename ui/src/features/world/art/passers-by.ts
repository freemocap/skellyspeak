import type { PersonLook, SquarePersonView, WorldPaint } from '../../../generated/contracts'
import { AROUND, FRAME, holding, spareHand } from './holding'
import { ramp } from './holding-parts'
import { ACCENTS, RAMPS, type Color, type Ramp } from './palette'
import { STANDINS, braids, cap, curls, earrings, flower, hemmed, lowBun, mustache, pressed, shaded, tie, unlined } from './passers-wear'
import { at, crop, outline, put, rect, sprite, stamp, type Sprite } from './pixels'
import { PORTRAIT_SIZE, portrait, type Expression } from './portraits'

/** Somebody who stands on a town square, with everything that can be said of them: the faces that everybody in the villages has, and what
 * the game on the square asks about made so clear that it is seen at a glance, also where a face is as small as a thumb. */

/** A portrait goes on below for so many rows that only show while somebody hops. */
export const BUST = PORTRAIT_SIZE + 12
export interface Face extends Expression {
  /** Where they look: to the left, at whoever looks at them, or to the right. */
  look?: -1 | 0 | 1
  /** They are so glad that their eyes are closed. */
  glad?: boolean
  /** Their mouth is a straight line: it is not they who are looked for. */
  sorry?: boolean
}
export const CALM: Face = { mouth: 'closed', blink: false }

type Paints = Partial<Record<WorldPaint, Ramp>>
/** Colors with a name that nobody has to think about. The fourth and fifth tone make up most of a shirt, the third and fourth most of a
 * head of hair, so these say what color it is. */
const [RED, BLUE] = [ramp('3a0a1c 6a1027 98182f c4273a e04440 f77f69'), ramp('0e1f47 17316e 1d4797 2560c0 3b82e0 7db9f5')]
const SHIRTS: Paints = {
  red: RED, cobalt: BLUE, leaf: ramp('0f3323 175030 1f6d3b 2f8d45 4cb155 93dc74'), gold: ramp('55331a 8a5a1c c08521 e8b026 fbd43c fff2a6'),
  white: ramp('5b6a8a 8a9bba b4c2d8 d9e2ee f3f6fa ffffff'), charcoal: ramp('0a0910 100f18 181721 22202c 312f3e 565469'),
  violet: ramp('25123e 3c1e62 542a87 6f3aae 8f55d3 bd93f0'), pink: ramp('5a2142 8f3a66 c65687 ec7ba6 fda3c4 ffd6e4'),
}
const [BLACK, BROWN, GRAY] = ['08070c 0f0e16 181722 252534 393b52 666d92', '21100e 371c15 4f2a1c 6d3d26 8f5632 b98050', '494f60 6e7688 98a0b1 bfc6d1 e1e5eb ffffff'].map(ramp)
const HAIR: Paints = {
  black: BLACK, charcoal: BLACK, teak: BROWN, wood: BROWN, grey: GRAY, silver: GRAY, gold: ramp('5f3a19 93601f c98f2c edbc40 fbdb6c fff5bf'), orange: ramp('4a1612 76251a a6361c d14f21 f07433 ffb070'),
}
/** A tie is told from the shirt behind it. Most of them are red. */
const TIES: Paints = { red: BLACK, pink: BLUE, gold: BLUE, cobalt: RAMPS.gold, violet: RAMPS.gold }
export const shirtOf = (paint: WorldPaint): Ramp => SHIRTS[paint === 'black' ? 'charcoal' : paint] ?? RAMPS[paint]
export const hairOf = (paint: WorldPaint): Ramp => HAIR[paint] ?? RAMPS[paint]

/** All of them down to the chest, with nothing in their hands. */
export function bust(person: SquarePersonView, face: Face = CALM): Sprite {
  const { look, seed } = person, { headwear, cut } = look, veiled = headwear === 'scarf', hatted = headwear !== 'none' && !veiled
  const own = { ...look, top: STANDINS.shirt, hair: STANDINS.hair, bottom: STANDINS.scarf, headwear: headwear === 'cap' ? 'none' as const : headwear }
  const drawn = unlined(portrait(own, face, seed, true))
  if (veiled) hemmed(drawn, RAMPS[look.skin])
  else {
    if (hatted) pressed(drawn)
    if (cut === 'curly') curls(drawn, seed)
    if (cut === 'bun' && hatted) lowBun(drawn, spareHand(person.holds) === 'left' ? -1 : 1)
    if (cut === 'braids') braids(drawn)
  }
  if (person.tie) tie(drawn, TIES[look.top] ?? RED)
  brows(drawn, look.skirt, !face.glad); eyes(drawn, look, face)
  if (person.mustache && !look.beard) mustache(drawn)
  if (headwear === 'cap') cap(drawn)
  const art = painted(drawn, [[STANDINS.shirt, shirtOf(look.top)], [STANDINS.hair, hairOf(look.hair)], [STANDINS.scarf, RAMPS[look.bottom]]])
  // Gold is not seen on fair hair.
  const fair = look.hair === 'gold' || look.hair === 'orange'
  if (person.earrings && !veiled) earrings(art, fair)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  if (person.flower) flower(art, fair)
  return art
}
/** Puts the real colors where others stood for them, and has their shirt go on below for when they hop. */
function painted(drawn: Sprite, paints: readonly (readonly [keyof typeof RAMPS, Ramp])[]): Sprite {
  const real = new Map<Color, Color>(), art = sprite(PORTRAIT_SIZE, BUST)
  for (const [from, to] of paints) RAMPS[from].forEach((tone, nth) => { real.set(tone, to[nth]); real.set(shaded(tone), shaded(to[nth])) })
  drawn.data.forEach((tone, n) => { art.data[n] = real.get(tone) ?? tone })
  return goesOn(art)
}
function goesOn(art: Sprite): Sprite {
  const { width, data } = art
  for (let y = PORTRAIT_SIZE; y < BUST; y += 1) data.copyWithin(y * width, (PORTRAIT_SIZE - 1) * width, PORTRAIT_SIZE * width)
  return art
}

/** Somebody whom one has met looks as they do everywhere, and has eyes that can go to and fro as well. */
export function villager(look: PersonLook, seed: number, face: Face = CALM): Sprite {
  const art = sprite(PORTRAIT_SIZE, BUST)
  art.data.set(portrait(look, face, seed, true).data)
  eyes(art, look, face)
  return goesOn(art)
}

/** Somebody in the crowd with what they hold, in a picture that has room for all of it. */
export function whole(person: SquarePersonView, face: Face = CALM): Sprite {
  const art = sprite(FRAME.width, FRAME.height), held = person.holds && holding(person.holds, person.look, shirtOf(person.look.top))
  if (held?.behind) stamp(art, held.behind, 0, 0)
  stamp(art, bust(person, face), AROUND.left, AROUND.top)
  if (held) stamp(art, held.before, 0, 0)
  return art
}
/** The picture of somebody in the crowd, as large as a portrait. An umbrella needs some room over their head. */
export const passerBy = (person: SquarePersonView, expression: Expression = CALM): Sprite =>
  crop(whole(person, expression), AROUND.left, AROUND.top - (person.holds === 'umbrella' ? 9 : 0), PORTRAIT_SIZE, PORTRAIT_SIZE)

// --- Their faces ---

/** Where each eye begins, and which way is out. */
const EYES = [[22, -1], [37, 1]] as const
const MOUTH = { left: 28, right: 36, top: 41 }

function eyes(art: Sprite, { glasses, skin }: PersonLook, { mouth, blink, glad, sorry, look = 0 }: Face): void {
  const [ink, tones, lips] = [RAMPS.black[0], RAMPS[skin], RAMPS.rose]
  for (const [x] of EYES) {
    if (glad) {
      // Two bows, as they are when somebody laughs. They are narrower behind glasses.
      const [from, to] = glasses ? [0, 5] : [-1, 6]
      for (let y = 29; y < 36; y += 1) rect(art, x + from, y, to - from, 1, tones[y < 34 ? 4 : 3])
      rect(art, x + 1, 30, 3, 1, ink); rect(art, x, 31, 5, 1, ink)
      for (const step of glasses ? [0, 4] : [-1, 0, 4, 5]) put(art, x + step, 32, ink)
    } else if (!blink && look !== 0) for (let y = 30; y < 35; y += 1) {
      const iris = [1, 2, 3].map(step => at(art, x + step, y))
      rect(art, x, y, 5, 1, ACCENTS.white); iris.forEach((tone, step) => put(art, x + 1 + step + look, y, tone))
    }
  }
  if (!sorry || mouth !== 'closed') return
  for (const x of [MOUTH.left, MOUTH.right]) if (at(art, x, MOUTH.top) === lips[1] || at(art, x, MOUTH.top) === lips[2]) { put(art, x, MOUTH.top, tones[3]); put(art, x, MOUTH.top + 2, lips[1]) }
}

/** Whoever wears a skirt is somebody's sister or aunt and has her lashes done. All the others are brothers and uncles with strong brows. */
function brows(art: Sprite, skirt: boolean, open: boolean): void {
  for (const [x, out] of EYES) {
    const corner = out < 0 ? x - 1 : x + 5
    if (!skirt) rect(art, x, 25, 5, 1, RAMPS[STANDINS.hair][1])
    else if (open) { put(art, corner, 29, RAMPS.black[0]); put(art, corner + out, 28, RAMPS.black[0]) }
  }
  if (skirt) rect(art, MOUTH.left + 2, MOUTH.top + 2, 5, 1, RAMPS.rose[2])
}
