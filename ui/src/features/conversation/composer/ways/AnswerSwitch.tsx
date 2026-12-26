import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import type { Saying, WaysHere } from '../../../../domain/conversation/answer-ways'
import type { AnswerWay, MessageCoins } from '../../../../generated/contracts'
import { WAY_NAMES } from './names'

/** What the ways bring, and how an amount of it is drawn. */
export interface WaysPay { coins: MessageCoins; draw: (amount: number) => ReactNode }

/** How long a word about a way that is closed stays. */
const WHY_MS = 2600

/** How the next message is made: all the ways side by side, the one in use lit, and one press to any other. */
export function AnswerSwitch({ here: { way, offered, closed }, saying, pays = null, disabled = false, small = false, onChoose }: {
  here: Pick<WaysHere, 'way' | 'offered' | 'closed'>
  saying: Saying
  pays?: WaysPay | null
  /** Something is being recorded or sent. */
  disabled?: boolean
  /** There is little room: the names go under the signs, and what each of them brings stands on the big button. */
  small?: boolean
  onChoose: (way: AnswerWay) => void
}) {
  const tr = useI18n()
  const [why, setWhy] = useState<string | null>(null)
  useEffect(() => {
    if (why === null) return
    const timer = setTimeout(() => setWhy(null), WHY_MS)
    return () => clearTimeout(timer)
  }, [why])
  // Whoever wants a single way needs nothing to change it with.
  if (offered.length < 2) return null

  const reason: string | null = saying === 'no-microphone' ? tr('There is no microphone here') : saying === 'not-heard' ? tr('Nobody hears this language yet')
    : saying === 'misheard' ? tr('Often misheard in this language') : null
  const choose = (next: AnswerWay) => {
    setWhy(next === 'said' ? reason : null)
    if (next !== way && !(next === 'said' && closed)) onChoose(next)
  }
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const by = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const open = offered.filter(id => id !== 'said' || closed === null), next = open[(open.indexOf(way) + by + open.length) % open.length]
    event.currentTarget.querySelector<HTMLElement>(`[data-way="${next}"]`)?.focus()
    choose(next)
  }
  return <div className="answer-switch" role="radiogroup" aria-label={tr('How to answer')} data-small={small || undefined} onKeyDown={walk}>
    {offered.map(id => {
      const { name, short, about, icon } = WAY_NAMES[id], shut = id === 'said' && closed !== null
      return <button key={id} type="button" role="radio" data-way={id} aria-checked={id === way} aria-disabled={shut || undefined} disabled={disabled} tabIndex={id === way ? 0 : -1}
        aria-label={tr(name)} title={(id === 'said' && reason) || `${tr(name)}: ${tr(about)}`} onClick={() => choose(id)}>
        <ToolbarIcon name={icon} size={small ? 18 : 16} /><span>{tr(short)}</span>{!small && pays?.draw(pays.coins[id])}
      </button>
    })}
    {why && <span className="voice-soon" role="status">{why}</span>}
  </div>
}
