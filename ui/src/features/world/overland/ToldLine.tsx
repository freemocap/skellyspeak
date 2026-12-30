import { ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { TargetText } from '../../../components/reading/TargetText'
import type { Shown } from '../../../domain/conversation/answer-ways'
import { languageFor } from '../../../platform/ipc/tauri'
import { LineBlock } from '../lines/Line'
import type { ToldMark } from './state'

const ALL: Shown = { meanings: true, sounds: true }

/** What somebody elsewhere has said about a place, as the message that it was: it can be heard and translated, and its words open. */
export function ToldLine({ told: { said, languageId, varietyId } }: { told: ToldMark }) {
  const language = languageId ? languageFor(languageId, varietyId ?? undefined) : undefined
  // Their village is not there any more, so nobody knows what this is in, and there is nothing to look up in it.
  if (!language || !varietyId) return <ReadingScopeContext value={null}><TargetText text={said} /></ReadingScopeContext>
  return <LineBlock line={{ text: said, varietyId }} shown={ALL} language={language} />
}
