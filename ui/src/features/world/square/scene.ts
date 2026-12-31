import type { Speaker, SquarePersonView } from '../../../generated/contracts'
import type { Drawn } from '../gym/GymFrame'

/** What the picture of the square and whoever plays on it say to each other. The picture knows no rules, and whoever knows the rules
 * draws nothing. */

/** Where somebody of the crowd stands, in CSS pixels from the upper left corner of the picture. */
export interface Spot { person: number; x: number; y: number; width: number; height: number }

export interface SquareStage extends Drawn {
  /** Before a round: people come by and go on, a few at a time, and nobody is looked for. */
  stroll: () => void
  /** The crowd of a round comes in, everybody to a place of their own. Done when all of them stand there. */
  gather: (people: readonly SquarePersonView[], there: readonly number[]) => Promise<void>
  /** Whoever is looking for somebody comes up in front of them. Done when they stand there. */
  arrive: (who: Speaker) => Promise<void>
  /** They speak, or have finished. */
  speak: (on: boolean) => void
  /** It is not this one, who shakes their head and is crossed out from then on. */
  wrong: (person: number) => void
  /** Everybody who was crossed out is back. */
  clear: () => void
  /** This one waves, so that nobody can miss them. Null for nobody. */
  wave: (person: number | null) => void
  /** It is this one. They are glad, and go off together with whoever was looking for them. `comes` takes their place as soon as that is
   * free. Done when there is room in front for the next one. */
  found: (person: number, comes: number | null) => Promise<void>
  /** At the end of a round everybody who is still there is glad, a little or a lot. */
  cheer: (much: boolean) => void
  /** Somebody points at one of them, or has reached them with the keys. Null for nobody. */
  point: (person: number | null) => void
  /** Where a coin comes from, on the page. */
  purse: () => { x: number; y: number }
}

export interface SquareStageOptions {
  /** Nothing moves by itself, and everybody is where they are going at once. */
  still: boolean
  /** Where everybody of the crowd can be pressed, whenever that changes. Nobody who is on the way, crossed out or gone is among them. */
  onSpots: (spots: readonly Spot[]) => void
  /** Where the mouth of whoever is looking for somebody is, for the bubble over it, in CSS pixels from the upper left corner of the
   * picture. Null while nobody stands there. */
  onBubble: (at: { x: number; y: number } | null) => void
}
