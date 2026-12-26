import { useState } from 'react'
import { useI18n } from '../../../../components/localization/i18n'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { hasGap } from '../../../../domain/world/phrasebook'
import type { LinesToPick } from '../../../../generated/contracts'

/** What a line looks like on the page. */
export interface Script { lang?: string; dir: 'ltr' | 'rtl'; /** Show it in Latin letters as well. */ latin: boolean }

/** Four lines, of which some answer what was just said. One that does not is not sent: it says what it
 * means and which question it would have answered, and costs nothing but a second look. What only the
 * learner knows is left open in it, and is theirs to write. */
export function PickLines({ lines, script, meanings, disabled, onPick, onMiss }: {
  lines: LinesToPick['lines']
  script: Script
  /** What every line means stands under it from the beginning. */
  meanings: boolean
  disabled: boolean
  /** `missed` counts the lines before it that answered nothing. */
  onPick: (text: string, missed: number) => void
  onMiss: () => void
}) {
  const tr = useI18n()
  const [missed, setMissed] = useState<readonly string[]>([])
  return <ul className="pick-lines" aria-label={tr('Lines to pick from')}>
    {lines.map(({ text, romanized, meaning, answers, instead }) => {
      const wrong = missed.includes(text)
      return <li key={text}><button type="button" className="pick-line" disabled={disabled || wrong} data-missed={wrong || undefined} onClick={() => {
        if (answers) onPick(text, missed.length)
        else { setMissed([...missed, text]); onMiss() }
      }}>
        <span className="answer-text" lang={script.lang} dir={script.dir}>{text}</span>
        {script.latin && romanized && <small className="answer-latin" dir="ltr">{romanized}</small>}
        {(meanings || wrong) && meaning && <small>{meaning}</small>}
        {hasGap(text) && <small className="pick-open"><ToolbarIcon name="keyboard" size={13} />{tr('You write the rest')}</small>}
        {wrong && <small className="pick-instead" role="status">{tr('It answers: {question}', { question: instead ?? '' })}</small>}
      </button></li>
    })}
  </ul>
}
