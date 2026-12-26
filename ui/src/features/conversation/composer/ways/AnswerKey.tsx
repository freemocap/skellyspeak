import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import type { Saying, WaysHere } from '../../../../domain/conversation/answer-ways'
import type { AnswerWay, MessageCoins } from '../../../../generated/contracts'
import { WAY_NAMES } from './names'

/** What the ways bring, and how an amount of it is drawn. */
export interface WaysPay { coins: MessageCoins; draw: (amount: number) => ReactNode }

/** Changes how the next message is made. One press leads to the other way: from any quiet one to saying
 * it, and back to the quiet one used last. The arrow beside it opens all of them. It stands at the end of
 * the answer's one row of controls and stays there, whichever way is in use. */
export function AnswerKey({ here, saying, pays = null, disabled = false, onChoose }: {
  here: WaysHere
  saying: Saying
  pays?: WaysPay | null
  /** Something is being recorded or sent. */
  disabled?: boolean
  onChoose: (way: AnswerWay) => void
}) {
  const tr = useI18n()
  const [open, setOpen] = useState(false)
  const key = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLButtonElement>(null)
  const { way, other, offered, closed } = here
  // With two ways the key only goes back and forth. It says why one of them is closed all the same.
  const more = offered.length > 2 || (closed !== null && offered.includes('said'))
  useEffect(() => {
    if (!open) return
    const card = key.current!.querySelector('[role="menu"]')!
    ;(card.querySelector<HTMLElement>('[aria-checked="true"]') ?? card.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({ preventScroll: true })
    const leave = (event: Event) => { if (!key.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', leave)
    document.addEventListener('focusin', leave)
    return () => { document.removeEventListener('pointerdown', leave); document.removeEventListener('focusin', leave) }
  }, [open])
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  if (other === null && !more) return null

  const choose = (next: AnswerWay) => { setOpen(false); arrow.current?.focus({ preventScroll: true }); if (next !== way) onChoose(next) }
  const reason = (id: AnswerWay): string | null => id !== 'said' ? null
    : saying === 'no-microphone' ? tr('There is no microphone here') : saying === 'not-heard' ? tr('Nobody hears this language yet')
    : saying === 'misheard' ? tr('Often misheard in this language') : null
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); arrow.current?.focus(); return }
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')], at = rows.indexOf(document.activeElement as HTMLElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault(); rows[(next + rows.length) % rows.length]?.focus()
  }
  const instead = other && tr('{way} instead', { way: tr(WAY_NAMES[other].name) })
  return <div className="answer-key" ref={key}>
    {other && <button type="button" className="voice-mini answer-key-flip" disabled={disabled} aria-label={instead!} title={instead!} onClick={() => choose(other)}>
      <ToolbarIcon name={WAY_NAMES[other].icon} size={15} /><span>{tr(WAY_NAMES[other].short)}</span></button>}
    {more && <button ref={arrow} type="button" className="voice-mini voice-mini-icon answer-key-all" disabled={disabled} aria-haspopup="menu" aria-expanded={open}
      aria-label={tr('All ways to answer')} title={tr('All ways to answer')} onClick={() => setOpen(!open)}><ToolbarIcon name="chevron" size={14} /></button>}
    {open && <div className="answer-ways" role="menu" aria-label={tr('How to answer')} onKeyDown={walk}>
      {offered.map(id => {
        const { name, about, icon } = WAY_NAMES[id], why = reason(id)
        return <button key={id} type="button" role="menuitemradio" aria-checked={id === way} disabled={id === 'said' && closed !== null} data-way={id} onClick={() => choose(id)}>
          <ToolbarIcon name={icon} size={18} />
          <span><strong>{tr(name)}</strong><small>{why ?? tr(about)}</small></span>
          {pays?.draw(pays.coins[id])}
        </button>
      })}
    </div>}
  </div>
}
