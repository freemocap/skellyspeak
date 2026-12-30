import { useState } from 'react'
import { ActivityIndicator } from '../../../../components/feedback/ActivityIndicator'
import { useI18n } from '../../../../components/localization/i18n'
import { TargetText } from '../../../../components/reading/TargetText'
import { timesOf, type Time, type Turn } from '../../../../domain/conversation/building'
import { messageKey } from '../../../../domain/localization'
import type { WordToBuild } from '../../../../generated/contracts'
import type { Script } from './PickLines'

const TIME_NAMES: Record<Time, string> = { before: messageKey('Before'), now: messageKey('Now'), later: messageKey('Later') }
/** How far the writing of the forms has got. */
export type FormsState = 'there' | 'coming' | 'failed'

/** Every form of a word, in its open card, one press each. What tells them apart is what they mean, so that always
 * stands with them. */
export function WordForms({ word: { text, forms }, is, state, script, disabled, onTurn, onAgain }: {
  word: WordToBuild
  /** The form that it has now. */
  is: Turn | null
  state: FormsState
  script: Script
  disabled: boolean
  onTurn: (turn: Turn) => void
  onAgain: () => void
}) {
  const tr = useI18n()
  const times = timesOf(forms)
  const [picked, setPicked] = useState<Time>(is?.time ?? 'now')
  const time = times.includes(picked) ? picked : times[0]
  if (!forms) return state === 'failed'
    ? <div className="build-note">{tr('Its other forms did not come.')} <button type="button" className="btn" onClick={onAgain}>{tr('Try again')}</button></div>
    : <div className="build-note"><ActivityIndicator label={tr('Loading its forms…')} /></div>
  // It is said in the open card of this very word.
  if (!time) return <div className="build-note">{tr.rich('{word} never changes', { word: <b key="word" className="answer-text" lang={script.lang} dir={script.dir}><TargetText text={text} interactive={false} /></b> })}</div>
  return <div className="build-forms">
    {times.length > 1 && <div className="build-times" role="radiogroup" aria-label={tr('When it happens')}>
      {times.map(one => <button key={one} type="button" role="radio" aria-checked={one === time} onClick={() => setPicked(one)}>{tr(TIME_NAMES[one])}</button>)}
    </div>}
    <div className="build-turns" role="group" aria-label={tr('Its other forms')}>
      {forms[time].map((form, nth) => <button key={nth} type="button" aria-pressed={is?.time === time && is.nth === nth} disabled={disabled} onClick={() => onTurn({ time, nth })}>
        {/* It stands on the key that takes this form, with what it means and how it is read. */}
        <span className="answer-text" lang={script.lang} dir={script.dir}><TargetText text={form.text} interactive={false} /></span>
        {form.romanized && <small className="answer-latin" dir="ltr">{form.romanized}</small>}
        <small dir="auto">{form.meaning}</small></button>)}
    </div>
  </div>
}
