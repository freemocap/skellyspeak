import { useRef, type ReactNode } from 'react'
import { useI18n } from '../../../../components/localization/i18n'
import { Resizable } from '../../../../components/layout/Resizable'
import type { LineIdea } from '../../../../generated/contracts'
import { useWholeRows } from './useWholeRows'

/** What could be said, above whatever the answer is made with. It takes its room from the conversation, can be dragged
 * higher and lower, and is not there as long as nothing is in it. */
export function IdeasShelf({ children }: { children: ReactNode }) {
  const tr = useI18n()
  const shelf = useRef<HTMLDivElement>(null)
  useWholeRows(shelf, '.answer-ideas > li, .talk-lines > li, .build-goals > button')
  return <Resizable id="chat-ideas" label={tr('Resize the ideas')} min={52} className="composer-shelf"><div className="composer-ideas whole-rows" ref={shelf}>{children}</div></Resizable>
}

/** What can be said with the words that lie there, in one's own language. The one that is chosen stands over the line
 * until it is said. */
export function Goals({ ideas, goal, onGoal }: { ideas: readonly LineIdea[]; goal: LineIdea | null; onGoal: (goal: LineIdea | null) => void }) {
  const tr = useI18n()
  return <div className="build-goals" role="group" aria-label={tr('Ideas')} lang={tr.browserLocale}>
    {ideas.map(idea => { const chosen = idea.text === goal?.text; return <button key={idea.text} type="button" dir="auto" aria-pressed={chosen} onClick={() => onGoal(chosen ? null : idea)}>{idea.meaning}</button> })}
  </div>
}
