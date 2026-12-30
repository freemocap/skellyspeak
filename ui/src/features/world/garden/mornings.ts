import { playDry, playEffect } from '../../../platform/audio/world/world-sound'
import type { Noise } from './stage'

/** After every third night there is a small scene in the morning, without a word: Number Munchers had one after every third level, and
 * that is what people remember of it (docs/notes/town-game-transition/46-what-makes-learning-games-fun.md). */
const EVERY = 3
const NIGHTS = 'skellyspeak_garden_nights'

/** Counts a night that was played to its end, on this device. Which scene comes after it, or null where there is none. */
export function sceneAfterNight(): number | null {
  const kept = Number(localStorage.getItem(NIGHTS)), nights = (Number.isSafeInteger(kept) && kept > 0 ? kept : 0) + 1
  localStorage.setItem(NIGHTS, String(nights))
  return nights % EVERY === 0 ? nights / EVERY - 1 : null
}

/** What is heard in it. */
export function noise(kind: Noise): void {
  switch (kind) {
    case 'step': playEffect({ kind: 'step', on: 'grass' }); break
    case 'thud': playEffect({ kind: 'thud' }); break
    case 'splash': playEffect({ kind: 'drip' }); break
    case 'whoosh': playEffect({ kind: 'whiff' }); break
    case 'pop': playDry({ kind: 'pop', nth: 4 }); break
    case 'munch': playDry({ kind: 'munch' }); break
  }
}
