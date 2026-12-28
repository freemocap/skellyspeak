import type { StoredTurn } from '../../types'



/// The most recent turn that has a reply, or null.
///
/// A plain backward scan rather than `[...turns].reverse().find(...)`: that
/// copies the whole conversation, and it ran three times per render.
export function latestAnswered(turns: StoredTurn[]): StoredTurn | null {
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].assistant) return turns[i]
  }
  return null
}


