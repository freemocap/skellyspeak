import type { Gesture } from './acting'

/** What the great Skelly tells his tiny piece, one thing at a time, what he does, and what happens meanwhile. */
export const STORY: readonly { says: string; does: Gesture; brings?: 'hop' | 'brambles' }[] = [
  { says: 'Hello! We are Skelly. All of Skelly. And you, little one, are a tiny piece of Us.', does: 'hello', brings: 'hop' },
  { says: 'This is Our favorite world. So many people! So many ways to say everything!', does: 'show' },
  { says: 'Oh no. Babel brambles! They grow wherever people stop understanding each other.', does: 'shock', brings: 'brambles' },
  { says: 'They hold on to everybody. But you are all bones. They can never hold you!', does: 'bones' },
  { says: 'Go down and talk with people. Each time they understand you, the brambles let go.', does: 'go' },
]
export const ASKS = 'Which languages? Choose as many as you like.'
export const FAREWELL = 'Splendid! Off you go, little one!'
