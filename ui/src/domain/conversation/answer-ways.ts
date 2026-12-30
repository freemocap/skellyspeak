import type { AnswerWay } from '../../generated/contracts'
import { messageKey } from '../localization'

/** How a message can be made, from the most of one's own doing to the least. */
export const WAYS: readonly AnswerWay[] = ['said', 'typed', 'built', 'picked']

/** What somebody has chosen: the ways in the order they were last used, the one in use first, and
 * those they do not want offered. */
export interface KeptWays { used: readonly AnswerWay[]; hidden: readonly AnswerWay[] }

/** Whether saying something works here: there is no microphone or nobody hears the language; or it is
 * heard, but so badly that nobody should have to begin with it. */
export type Saying = 'heard' | 'misheard' | 'no-microphone' | 'not-heard'

export interface WaysHere {
  /** The one in use. */
  way: AnswerWay
  /** All of them, as far as they are wanted, whether they work here or not. */
  offered: readonly AnswerWay[]
  /** Why saying it is closed. */
  closed: Exclude<Saying, 'heard' | 'misheard'> | null
}

export function waysHere({ used, hidden }: KeptWays, saying: Saying): WaysHere {
  const offered = WAYS.filter(way => !hidden.includes(way))
  const closed = saying === 'heard' || saying === 'misheard' ? null : saying
  const open = offered.filter(way => way !== 'said' || closed === null)
  const unused = open.filter(way => !used.includes(way))
  // Whoever has not chosen writes where they would mostly be misheard.
  if (saying === 'misheard') unused.sort((a, b) => Number(a === 'said') - Number(b === 'said'))
  const order = [...used.filter(way => open.includes(way)), ...unused]
  // Writing works everywhere, wanted or not.
  return { way: order[0] ?? 'typed', offered, closed }
}

export const chosen = (way: AnswerWay, kept: KeptWays): KeptWays => ({ ...kept, used: [way, ...kept.used.filter(other => other !== way)] })

/** Offers a way or takes it away. One of them always stays. */
export function offering(way: AnswerWay, offered: boolean, kept: KeptWays): KeptWays {
  const hidden = WAYS.filter(other => other === way ? !offered : kept.hidden.includes(other))
  return hidden.length < WAYS.length ? { ...kept, hidden } : kept
}

/** What becomes of a line that is held out to somebody, by how they answer: its sign, and what a press on that does. */
export const LINE_USES = {
  said: { icon: 'mic', about: messageKey('Say this out loud') },
  typed: { icon: 'keyboard', about: messageKey('Add to your message') },
  built: { icon: 'send', about: messageKey('Say this') },
  picked: { icon: 'send', about: messageKey('Say this') },
} as const satisfies Record<AnswerWay, { icon: string; about: string }>

/** What is known about a line that somebody else wrote. */
export interface LineAbout { romanized: string | null; meaning: string }
/** What of that is shown with it. */
export interface Shown { meanings: boolean; sounds: boolean }
/** Takes such a line for the learner's next message: all of it, or only its start. */
export type TakeLine = (text: string, whole: boolean, about?: LineAbout) => void
