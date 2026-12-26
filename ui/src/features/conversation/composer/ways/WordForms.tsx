import { useLayoutEffect, useRef, useState } from 'react'
import { ActivityIndicator } from '../../../../components/feedback/ActivityIndicator'
import { useI18n } from '../../../../components/localization/i18n'
import { timesOf, turned, type Placed, type Time, type Turn } from '../../../../domain/conversation/building'
import { messageKey } from '../../../../domain/localization'
import type { WordsToBuild, WordToBuild } from '../../../../generated/contracts'
import type { Script } from './PickLines'
import { WordFace } from './WordTile'

const TIME_NAMES: Record<Time, string> = { before: messageKey('Before'), now: messageKey('Now'), later: messageKey('Later') }
/** How far the writing of the forms has got. */
export type FormsState = 'there' | 'coming' | 'failed'

/** Every form of the word that was put down last or is chosen in the line, one press each. What tells them apart is
 * what they mean, so that always stands with them. */
export function WordForms({ words, placed, word, state, script, disabled, onTurn, onAgain }: {
  words: WordsToBuild
  placed: Placed
  word: WordToBuild
  state: FormsState
  script: Script
  disabled: boolean
  onTurn: (turn: Turn) => void
  onAgain: () => void
}) {
  const tr = useI18n()
  const { text, forms } = word
  const is = turned(words, placed), times = timesOf(forms)
  const [picked, setPicked] = useState<Time>(is?.time ?? 'now')
  const time = times.includes(picked) ? picked : times[0]
  const row = useRef<HTMLDivElement>(null)
  // Whoever has to find the right person begins with the first. A form that was chosen is in sight.
  useLayoutEffect(() => {
    const all = row.current
    if (!all) return
    const chosen = placed.turn && all.querySelector('[aria-pressed="true"]')
    all.scrollLeft = 0
    if (!chosen) return
    const own = chosen.getBoundingClientRect(), box = all.getBoundingClientRect()
    all.scrollLeft += own.left + own.width / 2 - (box.left + box.width / 2)
  }, [time, placed.key, forms !== null])

  if (!forms) return state === 'failed'
    ? <p className="build-note">{tr('Its other forms did not come.')} <button type="button" className="btn" onClick={onAgain}>{tr('Try again')}</button></p>
    : <p className="build-note"><ActivityIndicator label={tr('Its other forms are on their way…')} /></p>
  if (!time) return <p className="build-note">{tr.rich('{word} never changes', { word: <b key="word" className="answer-text" lang={script.lang} dir={script.dir}>{text}</b> })}</p>
  return <>
    {times.length > 1 && <div className="build-times" role="radiogroup" aria-label={tr('When it happens')}>
      {times.map(one => <button key={one} type="button" role="radio" aria-checked={one === time} onClick={() => setPicked(one)}>{tr(TIME_NAMES[one])}</button>)}
    </div>}
    <div className="build-turns" ref={row} role="group" aria-label={tr('Its other forms')} dir={script.dir}
      // A wheel goes along them, where they do not all fit.
      onWheel={({ currentTarget: all, deltaX, deltaY }) => { if (!deltaX && all.scrollWidth > all.clientWidth) all.scrollLeft += script.dir === 'rtl' ? -deltaY : deltaY }}>
      {forms[time].map((form, nth) => <button key={nth} type="button" aria-pressed={is?.time === time && is.nth === nth} disabled={disabled} onClick={() => onTurn({ time, nth })}><WordFace form={form} script={script} meanings /></button>)}
    </div>
  </>
}

/** Where a word of one's own is written, right under the line it goes into. */
export function OwnWord({ own, script, disabled, onWrite }: { own: string; script: Script; disabled: boolean; onWrite: (own: string) => void }) {
  const tr = useI18n()
  return <input className="field build-own" value={own} autoFocus maxLength={60} disabled={disabled} aria-label={tr('A word of your own')} placeholder={tr('A name, a place, whatever is missing')} lang={script.lang} dir="auto" autoCorrect="off" spellCheck={false} enterKeyHint="done"
    onChange={event => onWrite(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }} />
}
