import type { PersonLook, SquarePersonView, SquareThing } from '../../../generated/contracts'
import { THINGS } from '../art/holding'
import type { Crowd, Passer } from './stage-crowd'
import { dollOf } from './stage-doll'

/** Who is on the square while nobody plays there: people come by, stand for a while and go on. None of them is anybody in particular, and
 * most of them look as people do in that town. */

const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)]
const often = (much: number) => Math.random() < much
const SKINS: readonly PersonLook['skin'][] = ['porcelain', 'fair', 'tan', 'brown', 'deep'], HAIR: readonly PersonLook['hair'][] = ['black', 'teak', 'gold', 'orange', 'grey']
const SHIRTS: readonly PersonLook['top'][] = ['red', 'cobalt', 'leaf', 'gold', 'white', 'charcoal', 'violet', 'pink']
const CUTS: Record<'women' | 'men', readonly PersonLook['cut'][]> = { women: ['long', 'bob', 'bun', 'curly', 'braids'], men: ['short', 'short', 'curly'] }

function somebody(town: readonly PersonLook[]): SquarePersonView {
  const like = town.length > 0 && often(0.65) ? pick(town) : null, woman = often(0.5), beard = !woman && often(0.35), headwear = often(0.18) ? 'straw' : often(0.2) ? 'cap' : 'none', holds: SquareThing | null = often(0.7) ? pick(THINGS) : null
  const look: PersonLook = { skin: like?.skin ?? pick(SKINS), hair: like?.hair ?? pick(HAIR), cut: pick(CUTS[woman ? 'women' : 'men']), headwear, top: pick(SHIRTS), bottom: 'teal', skirt: woman, apron: null, beard, glasses: often(0.3) }
  return { look, mustache: !woman && !beard && often(0.25), earrings: woman && often(0.3), tie: false, flower: woman && headwear === 'none' && often(0.2), holds, seed: Math.floor(Math.random() * 1000) }
}

interface Strollers {
  /** From now on people come by, where there are so many places. */
  begin: (places: number) => void
  end: () => void
  step: (seconds: number) => void
}
/** They have numbers of their own, which nobody in a round has. */
const FIRST = -100
/** So many are there or on their way at the beginning. */
const FEW = 3
/** They are in no hurry. */
const longest = 2.6

/** `town` is how people look who live there. */
export function createStrollers(crowd: Crowd, still: boolean, town: readonly PersonLook[]): Strollers {
  let [places, next, number] = [0, 0, FIRST], stays = new Map<Passer, number>()
  const free = () => Array.from({ length: places }, (_, nth) => nth).filter(place => !crowd.all.some(passer => passer.place === place))
  function comes(waits = 0): void {
    const place = pick(free())
    if (place === undefined) return
    const person = somebody(town)
    number -= 1
    // One in four only crosses the square.
    stays.set(crowd.add(number, dollOf(person), place, person.seed, { side: often(0.5) ? -1 : 1, waits, longest }), often(0.25) ? 0 : 4 + Math.random() * 6)
  }
  return {
    begin(many) {
      places = many; stays = new Map(); next = 2.2
      for (let nth = 0; nth < Math.min(FEW, many - 1); nth += 1) comes(still ? 0 : nth * 0.9)
    },
    end() { places = 0; stays.clear() },
    step(dt) {
      if (places === 0) return
      for (const [passer, left] of stays) {
        if (passer.heads !== 'here') continue
        if (left > 0) stays.set(passer, left - dt)
        // They go on to the other side.
        else { stays.delete(passer); crowd.leave(passer, { side: passer.side < 0 ? 1 : -1, longest }) }
      }
      if ((next -= dt) > 0) return
      next = 1.6 + Math.random() * 2.6
      if (free().length > 1) comes()
    },
  }
}
