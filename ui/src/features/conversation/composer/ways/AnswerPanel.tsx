import type { ReactNode, Ref } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { Resizable } from '../../../../components/layout/Resizable'
import { useI18n } from '../../../../components/localization/i18n'
import type { AnswerWay } from '../../../../generated/contracts'

/** How low each way can be dragged, in CSS pixels. The styles keep one line of each in sight, however high that is. */
const LEAST = { typed: 100, built: 190, picked: 145 }

/** The answer where nothing is recorded, in the place of the recorder and in its look: what the message is made with, and
 * the same row of controls. Each can be dragged higher and lower at its top edge and keeps its own height, all of which
 * goes to what the message is made with. What could be said stands above it. */
export function AnswerPanel({ way, label, lead, controls, body, children }: {
  way: Exclude<AnswerWay, 'said'>
  label: string
  lead?: ReactNode
  /** What else is in reach under it. Without anything there is no row for it. */
  controls?: ReactNode
  /** For whoever wants to know how high the answer is. */
  body?: Ref<HTMLDivElement>
  children: ReactNode
}) {
  const tr = useI18n()
  return <>{lead}<Resizable key={way} id={`chat-${way}`} label={tr('Resize the answer')} min={LEAST[way]} className="composer-answer">
    <section className="voice-panel composer-voice answer-panel" data-way={way} aria-label={label}>
      <div className="answer-body" ref={body}>{children}</div>
      {controls && <div className="voice-controls one-row">{controls}</div>}
    </section>
  </Resizable></>
}

/** The button beside what is being made, where the microphone is otherwise. */
export function SendPad({ label, disabled, submit = false, onPress }: { label: string; disabled: boolean; submit?: boolean; onPress?: () => void }) {
  return <button type={submit ? 'submit' : 'button'} className="voice-pad answer-send" aria-label={label} title={label} disabled={disabled} onClick={onPress}>
    <ToolbarIcon name="send" size={22} />
  </button>
}
