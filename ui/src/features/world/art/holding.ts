import type { PersonLook, SquareThing } from '../../../generated/contracts'
import { cat, dog, hen, parrot } from './holding-animals'
import { bread, cake, cup, iceCream } from './holding-food'
import { book, letter, map } from './holding-paper'
import { handOf, sleeveOf, type Hand, type Held, type Piece } from './holding-parts'
import { balloon, clock, flowers, football, guitar, present, umbrella } from './holding-things'
import { RAMPS, type Ramp } from './palette'
import { sprite, stamp, type Sprite } from './pixels'
import { PORTRAIT_SIZE } from './portraits'

/** What somebody on a square has with them, how they hold it, and how it moves by itself. */

/** So much more room than a portrait it takes on each side, and so large is a picture of it. */
export const AROUND = { left: 14, top: 16, right: 14, low: 12 } as const
export const FRAME = { width: PORTRAIT_SIZE + AROUND.left + AROUND.right, height: PORTRAIT_SIZE + AROUND.top + AROUND.low } as const

/** What it looks like, in the `frame`th picture of it. Some are of another color where they would not be told from the shirt. */
const HELD: Record<SquareThing, (frame: number, shirt: PersonLook['top']) => Held> = {
  cat, dog, parrot, hen: (frame, shirt) => hen(frame, shirt === 'white'), book, letter, map, cup, bread, cake, ice_cream: iceCream, flowers, umbrella, guitar, balloon, ball: football, clock,
  present: (_, shirt) => present(shirt === 'red' || shirt === 'pink' ? RAMPS.cobalt : RAMPS.red),
}
export const THINGS = Object.keys(HELD) as readonly SquareThing[]
/** It has so many pictures, each lasts so many seconds, and then it rests so long. What never rests goes on and on. */
interface Habit { frames: number; lasts: number; rests: number }
const HABITS: Partial<Record<SquareThing, Habit>> = {
  cat: { frames: 4, lasts: 0.16, rests: 3.4 }, dog: { frames: 4, lasts: 0.2, rests: 1.3 }, hen: { frames: 2, lasts: 0.24, rests: 1.5 }, parrot: { frames: 4, lasts: 0.34, rests: 2.6 },
  cup: { frames: 4, lasts: 0.17, rests: 0 }, cake: { frames: 4, lasts: 0.13, rests: 0 }, umbrella: { frames: 4, lasts: 0.55, rests: 0 }, balloon: { frames: 8, lasts: 0.3, rests: 0 },
  guitar: { frames: 4, lasts: 0.12, rests: 2.8 }, ball: { frames: 4, lasts: 0.09, rests: 3.8 }, clock: { frames: 3, lasts: 0.07, rests: 5 },
}
const STILL: Habit = { frames: 1, lasts: 1, rests: 0 }
export const habitOf = (thing: SquareThing | null): Habit => (thing && HABITS[thing]) || STILL
/** Which hand they can do without for a moment. */
export const spareHand = (thing: SquareThing | null): Hand['side'] => thing === 'ice_cream' || thing === 'balloon' || thing === 'umbrella' || thing === 'guitar' ? 'left' : 'right'

interface Holding { behind: Sprite | null; before: Sprite }
/** The thing with the hands on it, and what of it is behind whoever has it. `without` leaves out a hand that waves. */
export function holding(thing: SquareThing, look: Pick<PersonLook, 'skin' | 'top'>, shirt: Ramp, frame = 0, without: Hand['side'] | null = null): Holding {
  const { behind, before, hands } = HELD[thing](frame, look.top), there = hands.filter(({ side }) => side !== without)
  const lay = (pieces: readonly Piece[]) => { const art = sprite(FRAME.width, FRAME.height); for (const one of pieces) stamp(art, one.art, one.x + AROUND.left, one.y + AROUND.top); return art }
  return { behind: behind ? lay(behind) : null, before: lay([...before, ...there.map(hand => sleeveOf(hand, shirt)), ...there.map(hand => handOf(hand, RAMPS[look.skin]))]) }
}
