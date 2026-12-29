import { useMemo, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { DAYS, shareOn, type Cover } from '../../../domain/world/coverage'

/** Round shares to end an axis with, of which the first that holds everything is taken. */
const TOPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]
const across = (day: number) => (day + DAYS) / (2 * DAYS) * 100

/** A share as it is written everywhere on the page: what is not nothing is never written as if it were. */
export function usePercent(): (share: number) => string {
  const tr = useI18n()
  return useMemo(() => {
    const write = (share: number, places: number) => tr.number(share, { style: 'percent', maximumFractionDigits: places })
    // The mark keeps its sign in front where people read from the right.
    return share => share > 0 && share < 0.001 ? `\u200e<${write(0.001, 1)}` : write(share, share < 0.1 ? 1 : 0)
  }, [tr])
}

/** How much was clear on each of the last days, and how much will be on the next ones if nobody is talked with. The day
 * that is pointed at is shown on the map. */
export function ClearedLine({ cover, day, dateOf, onDay }: { cover: Cover; day: number; dateOf: (day: number) => string; onDay: (day: number) => void }) {
  const tr = useI18n(), percent = usePercent()
  const most = Math.max(...Array.from({ length: 2 * DAYS + 1 }, (_, nth) => shareOn(cover, nth - DAYS)))
  const top = TOPS.find(one => one >= most) ?? 1
  const down = (one: number) => 100 - shareOn(cover, one) / top * 100
  const line = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, nth) => `${across(from + nth)},${down(from + nth)}`).join(' ')
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    onDay(Math.max(-DAYS, Math.min(DAYS, Math.round((event.clientX - left) / width * 2 * DAYS) - DAYS)))
  }
  const step = (event: KeyboardEvent) => {
    const to = { ArrowLeft: day - 1, ArrowRight: day + 1, Home: -DAYS, End: DAYS }[event.key]
    if (to === undefined) return
    event.preventDefault()
    onDay(Math.max(-DAYS, Math.min(DAYS, to)))
  }
  return <div className="cleared-line" dir="ltr">
    <span className="cleared-top">{percent(top)}</span>
    <div className="cleared-plot" role="slider" tabIndex={0} aria-label={tr('Cleared')} aria-valuemin={-DAYS} aria-valuemax={DAYS} aria-valuenow={day} aria-valuetext={`${dateOf(day)}: ${percent(shareOn(cover, day))}`}
      onPointerDown={point} onPointerMove={point} onPointerLeave={() => onDay(0)} onPointerCancel={() => onDay(0)} onPointerUp={event => { if (event.pointerType !== 'mouse') onDay(0) }} onBlur={() => onDay(0)} onKeyDown={step}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line className="cleared-now" x1={across(0)} x2={across(0)} y1="0" y2="100" />
        <polyline points={line(-DAYS, 0)} />
        <polyline className="cleared-ahead" points={line(0, DAYS)} />
      </svg>
      <i aria-hidden="true" style={{ left: `${across(day)}%`, top: `${down(day)}%` }} />
    </div>
    <div className="cleared-days"><span>{tr('30 days ago')}</span><span>{tr('Today')}</span><span>{tr('In 30 days')}</span></div>
  </div>
}
