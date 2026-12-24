/** What is going on in a conversation with a villager, as the village shows it: who said
 * what last, over their heads, and what either of them is doing. */
export interface TalkMoment {
  theirs: Said | null
  mine: Said | null
  /** They are working out what to say or saying it aloud, or the learner is speaking. */
  doing: 'thinking' | 'speaking' | 'recording' | null
}

/** `turn` counts exchanges, so the later of two lines can be told. */
export interface Said { turn: number; text: string }

export const QUIET: TalkMoment = { theirs: null, mine: null, doing: null }

/** Whose line stands over their head: the last one said. Until there is an answer to the
 * learner's, theirs is gone; once it comes, the learner's is. */
export function overhead({ theirs, mine }: TalkMoment): { theirs: string | null; mine: string | null } {
  const waiting = mine !== null && mine.turn > (theirs?.turn ?? -1)
  return waiting ? { theirs: null, mine: mine.text } : { theirs: theirs?.text ?? null, mine: null }
}
