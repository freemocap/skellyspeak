import { useRef, type PointerEvent } from 'react'
import type { PhrasebookLine } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { PhraseLine } from '../PhraseLine'

/** What comes and goes by itself in the village. As long as somebody looks a word up in something that was said there, it stays as it was. */
export function useStays<T>(value: T, looked: boolean): T {
  const kept = useRef(value)
  if (!looked) kept.current = value
  return kept.current
}

/** The card of a word lies over the village and is none of it: a press on it is not one on the ground, and pulling at it does not move
 * the view. Pulling at the word itself does, as anywhere else. */
const onItsCard = (event: PointerEvent) => { if (!event.currentTarget.contains(event.target as Node)) event.stopPropagation() }

/** Words over somebody's head. They are the app's own, so each of them opens when it is pressed. Beside them the ground is where it
 * always is. In a talk they stand in its window as well, with everything that can be done with a message. */
export function Said({ line, meaning = null, language, varietyId, talk = false }: {
  line: Pick<PhrasebookLine, 'text' | 'romanized'>
  meaning?: string | null
  language: LanguageInfo
  varietyId: string
  talk?: boolean
}) {
  return <span className={talk ? 'speech long' : 'speech'} onPointerDown={onItsCard}>
    <PhraseLine line={line} meaning={meaning} language={language} varietyId={varietyId} voice={talk ? null : undefined} />
  </span>
}
