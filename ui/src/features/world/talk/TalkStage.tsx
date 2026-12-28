import type { ReactNode } from 'react'
import { HeldTalk, useTalk } from './useTalk'

/** Keeps the talk that is going on for all the parts of its window. How it stood when it began is remembered in one
 * place, whatever else is taken off the screen in between. `said` tells the learner's messages apart. */
export function TalkStage({ replies, said, children }: { replies: number; said: number | null; children: ReactNode }) {
  return <HeldTalk value={useTalk(replies, said)}>{children}</HeldTalk>
}
