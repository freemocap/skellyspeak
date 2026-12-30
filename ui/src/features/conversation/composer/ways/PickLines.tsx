import { useRef, useState } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { MessageToSay } from '../../../../components/reading/MessageToSay'
import type { Shown } from '../../../../domain/conversation/answer-ways'
import { hasGap } from '../../../../domain/world/phrasebook'
import type { LinesToPick } from '../../../../generated/contracts'
import { useWholeRows } from './useWholeRows'

/** What a line looks like on the page. */
export interface Script { lang?: string; dir: 'ltr' | 'rtl' }

const ALL: Shown = { meanings: true, sounds: true }

/** Four lines, of which some answer what was just said. Each is a message like any in the chat, with its tools, and the key
 * at the end of those says it. One that does not answer is not sent: it says what it means and which question it would
 * have answered, and costs nothing but a second look. What only the learner knows is left open in it, and is theirs to
 * write. */
export function PickLines({ lines, script, shown, disabled, onPick, onMiss }: {
  lines: LinesToPick['lines']
  script: Script
  shown: Shown
  disabled: boolean
  /** `missed` counts the lines before it that answered nothing. */
  onPick: (text: string, missed: number) => void
  onMiss: () => void
}) {
  const tr = useI18n()
  const [missed, setMissed] = useState<readonly string[]>([])
  const list = useRef<HTMLUListElement>(null)
  useWholeRows(list, '.pick-line')
  return <ul className="pick-lines whole-rows" ref={list} aria-label={tr('Lines to pick from')}>
    {lines.map(({ text, romanized, meaning, answers, instead }) => {
      const wrong = missed.includes(text)
      return <li key={text} className="pick-line" data-missed={wrong || undefined} data-waiting={disabled || undefined}>
        <MessageToSay text={text} about={{ romanized, meaning }} shown={wrong ? ALL : shown} rtl={script.dir === 'rtl'} status={<>
          {hasGap(text) && <small className="pick-open"><ToolbarIcon name="keyboard" size={13} />{tr('You write the rest')}</small>}
          {wrong && <small className="pick-instead" role="status">{tr('It answers: {question}', { question: instead ?? '' })}</small>}
        </>}>
          <button type="button" className="pick-say" aria-label={tr('Say: {text}', { text })} title={tr('Say this')} disabled={disabled || wrong} onClick={() => {
            if (answers) onPick(text, missed.length)
            else { setMissed([...missed, text]); onMiss() }
          }}><ToolbarIcon name="send" size={17} /></button>
        </MessageToSay>
      </li>
    })}
  </ul>
}
