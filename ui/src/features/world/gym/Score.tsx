import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useReducedMotion } from '../../../platform/appearance/motion'

const COUNTS_MS = 650
/** From here on it was well done, and from here on it was not lost. */
const [WELL, FAIR] = [80, 50]
export const bandOf = (score: number) => score >= WELL ? 'well' : score >= FAIR ? 'fair' : 'poor'

/** A number that counts up to where it belongs. */
function useCounting(to: number): number {
  const still = useReducedMotion()
  const [now, setNow] = useState(still ? to : 0)
  const shown = useRef(now)
  useEffect(() => {
    if (still || typeof requestAnimationFrame !== 'function') { shown.current = to; setNow(to); return }
    const from = shown.current, began = performance.now()
    let frame = requestAnimationFrame(function step(at: number) {
      const share = Math.min(1, Math.max(0, (at - began) / COUNTS_MS))
      shown.current = Math.round(from + (to - from) * (1 - (1 - share) ** 3))
      setNow(shown.current)
      if (share < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [to, still])
  return now
}

/** How much of a line came across, of a hundred, and what is known of it from before. A press opens everything that was
 * measured. */
export function Score({ score, best, of, onOpen }: { score: number; best: number | null; /** So many out of so many. */ of?: readonly [number, number]; onOpen?: () => void }) {
  const tr = useI18n(), now = useCounting(score)
  const percent = (value: number) => tr.number(value / 100, { style: 'percent' })
  const note = best === null ? null : score > best ? tr('New best') : tr('Best {percent}', { percent: percent(best) })
  const inside = <><strong aria-hidden="true">{percent(now)}</strong><span className="sr-only">{percent(score)}</span>{note && <small>{note}</small>}{of && <small>{tr.number(of[0])}/{tr.number(of[1])}</small>}</>
  return onOpen ? <button type="button" className="gym-score" data-band={bandOf(now)} title={tr('What was measured')} onClick={onOpen}>{inside}</button> : <span className="gym-score" data-band={bandOf(now)}>{inside}</span>
}

/** One of several takes that can be looked at once more, as full as it came across. Its number is there once it is open. */
export function TakeKey({ score, label, open, onPress, children }: { score: number; label: string; open: boolean; onPress: () => void; children?: ReactNode }) {
  const tr = useI18n(), percent = tr.number(score / 100, { style: 'percent' }), name = `${label}: ${percent}`
  return <button type="button" className="gym-take-key" aria-pressed={open} aria-label={name} title={name} onClick={onPress}>
    {children}<i className="gym-fill"><i data-band={bandOf(score)} style={{ inlineSize: `${score}%` }} /></i>{open && percent}
  </button>
}

/** One of several scores, small. */
export function SmallScore({ score, pressed, label, onPress }: { score: number | null; pressed?: boolean; label?: string; onPress?: () => void }) {
  const tr = useI18n(), text = score === null ? '–' : tr.number(score / 100, { style: 'percent' })
  return onPress && score !== null ? <button type="button" className="gym-small-score" data-band={bandOf(score)} aria-pressed={pressed} aria-label={label ? `${label}: ${text}` : undefined} title={label} onClick={onPress}>{text}</button>
    : <span className="gym-small-score" data-band={score === null ? undefined : bandOf(score)} title={label}>{text}</span>
}
