import type { ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import type { AnswerWay } from '../../../../generated/contracts'

/** The answer where nothing is recorded, in the place of the recorder and in its look: what the message is
 * made with, and under it the same row of controls. It is as high as it has to be. */
export function AnswerPanel({ way, label, controls, children }: {
  way: Exclude<AnswerWay, 'said'>
  label: string
  /** What else is in reach under it. Without anything there is no row for it. */
  controls?: ReactNode
  children: ReactNode
}) {
  return <section className="voice-panel composer-voice answer-panel" data-way={way} aria-label={label}>
    <div className="answer-body">{children}</div>
    {controls && <div className="voice-controls">{controls}</div>}
  </section>
}

/** The big button beside what is being made, where the microphone is otherwise. */
export function SendPad({ label, disabled, submit = false, pay = null, onPress }: { label: string; disabled: boolean; submit?: boolean; /** What it brings. */ pay?: ReactNode; onPress?: () => void }) {
  return <button type={submit ? 'submit' : 'button'} className="voice-pad answer-send" aria-label={label} title={label} disabled={disabled} onClick={onPress}>
    <ToolbarIcon name="send" size={28} />{pay && <span className="pad-pay">{pay}</span>}
  </button>
}
