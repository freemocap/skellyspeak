import type { PersonLook, SquarePersonView, SquareThing } from '../../../generated/contracts'
import { bytesIn, letGo, sheetOf } from '../art/canvas'
import { AROUND, FRAME, habitOf, holding, spareHand } from '../art/holding'
import type { Piece } from '../art/holding-parts'
import { CLEAR, RAMPS, type Color, type Ramp } from '../art/palette'
import { CALM, bust, shirtOf, villager, whole, type Face } from '../art/passers-by'
import { sprite, stamp, type Sprite } from '../art/pixels'
import { raised, seeking } from '../art/waving'

/** All the pictures of one person, each of which is drawn once and kept as long as they are here. One takes about a thousandth of a second,
 * and some more on a phone, so those that are sure to be needed are drawn one at a time while nothing else is to be done. */

/** An arm, and where it is drawn. */
interface Raised { art: HTMLCanvasElement; x: number; y: number }
export interface Doll {
  readonly thing: SquareThing | null
  /** Head and chest, in the measure of a portrait. */
  face: (face: Face) => HTMLCanvasElement
  /** What they hold, in the measure of `FRAME`: what of it is behind them, and all the rest. `one` is for one hand of theirs being raised. */
  behind: (frame: number) => HTMLCanvasElement | null
  before: (frame: number, one: boolean) => HTMLCanvasElement | null
  /** All of them in gray, and the shape of all of them in the color of light, for an edge around whoever is pointed at. */
  pale: () => HTMLCanvasElement
  light: () => HTMLCanvasElement
  /** An arm that waves, and one with the hand over the eyes. */
  arm: (step: number) => Raised
  seeks: () => Raised
  /** Draws the next one of those that will be needed. It says whether there was any left. */
  ahead: () => boolean
  bytes: () => number
  clear: () => void
}

const WALKING: readonly Face[] = [{ ...CALM, look: 1 }, { ...CALM, look: -1 }]
const STANDING: readonly Face[] = [CALM, { ...CALM, blink: true }]
const GLAD: readonly Face[] = [{ mouth: 'wide', blink: false, glad: true }, { ...CALM, glad: true }]

/** Gray and faint, but still to be told from the others. */
const paled = (tone: Color): Color => {
  const gray = (tone & 255) * 0.3 + ((tone >> 8) & 255) * 0.59 + ((tone >> 16) & 255) * 0.11, to = Math.round(gray * 0.5 + 100)
  return ((255 << 24) | (to << 16) | (to << 8) | to) >>> 0
}
/** Another picture of the same shape. */
const recolored = (art: Sprite, change: (tone: Color) => Color): Sprite => ({ ...art, data: art.data.map(tone => tone === CLEAR ? tone : change(tone)) })

interface Drawings { look: PersonLook; shirt: Ramp; thing: SquareThing | null; draw: (face: Face) => Sprite; all: () => Sprite }
export const dollOf = (person: SquarePersonView): Doll => doll({ look: person.look, shirt: shirtOf(person.look.top), thing: person.holds, draw: face => bust(person, face), all: () => whole(person) })
/** Whoever is looking for one of them holds nothing. */
export const villagerDoll = (look: PersonLook, seed: number): Doll => doll({
  look, shirt: RAMPS[look.top], thing: null, draw: face => villager(look, seed, face),
  all() { const art = sprite(FRAME.width, FRAME.height); stamp(art, villager(look, seed), AROUND.left, AROUND.top); return art },
})

function doll({ look, shirt, thing, draw, all }: Drawings): Doll {
  const pictures = new Map<string, HTMLCanvasElement>(), arms = new Map<number | 'seeks', Raised>(), skin = RAMPS[look.skin]
  const kept = <Name, Made>(known: Map<Name, Made>, name: Name, make: () => Made): Made => { const made = known.get(name) ?? make(); known.set(name, made); return made }
  const picture = (name: string, make: () => Sprite) => kept(pictures, name, () => sheetOf(make())), arm = (name: number | 'seeks', make: () => Piece) => kept(arms, name, () => { const piece = make(); return { ...piece, art: sheetOf(piece.art) } })
  /** What they need as they come in first of all, and last what they look like when everybody cheers. */
  const soon: (() => unknown)[] = [
    ...WALKING.map(face => () => made.face(face)), () => made.behind(0), () => made.before(0, false), ...STANDING.map(face => () => made.face(face)),
    ...Array.from({ length: habitOf(thing).frames }, (_, frame) => () => [made.behind(frame), made.before(frame, false)]), ...GLAD.map(face => () => made.face(face)),
  ]
  const made: Doll = {
    thing,
    face: face => picture(`${face.mouth} ${face.sorry ? 'sorry ' : ''}${face.glad ? 'glad' : face.blink ? 'blink' : face.look ?? 0}`, () => draw(face)),
    // Nothing else has a part that is behind anybody.
    behind: frame => thing === 'umbrella' ? picture(`behind ${frame}`, () => holding(thing, look, shirt, frame).behind!) : null,
    before: (frame, one) => thing && picture(`before ${frame} ${one}`, () => holding(thing, look, shirt, frame, one ? spareHand(thing) : null).before),
    pale: () => picture('pale', () => recolored(all(), paled)),
    light: () => picture('light', () => recolored(all(), () => RAMPS.cream[5])),
    arm: step => arm(step, () => raised(spareHand(thing), skin, shirt, step)),
    seeks: () => arm('seeks', () => seeking(skin, shirt)),
    ahead() { const next = soon.shift(); next?.(); return next !== undefined },
    bytes: () => bytesIn(...pictures.values(), ...[...arms.values()].map(({ art }) => art)),
    clear() { letGo(...pictures.values(), ...[...arms.values()].map(({ art }) => art)); pictures.clear(); arms.clear(); soon.length = 0 },
  }
  return made
}
