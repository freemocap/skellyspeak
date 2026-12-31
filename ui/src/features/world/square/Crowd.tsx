import { useMemo, useRef, type Ref } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { inRows } from './spots'
import type { Spot } from './scene'

/** Everybody in the crowd as a key that lies over them in the picture. Nothing of that is drawn, and nothing tells what somebody looks
 * like: that is the answer. */
export function Crowd({ ref, spots, open, onAim, onPress, onPoint, onReach }: {
  ref: Ref<HTMLDivElement>
  spots: readonly Spot[]
  /** Somebody is looked for, so somebody can be pressed. */
  open: boolean
  /** Somebody puts a finger down here. False comes back where that was for something else, and then nobody was pressed. */
  onAim: () => boolean
  onPress: (person: number) => void
  /** Somebody points at one of them, or has reached them with the keys. Null for nobody. */
  onPoint: (at: { person: number; keys: boolean } | null) => void
  /** From here the keys go on. */
  onReach: (spot: Spot) => void
}) {
  const tr = useI18n(), aims = useRef(true)
  const all = useMemo(() => inRows(spots), [spots])
  return <div ref={ref} className="square-crowd" role="group" aria-label={tr('On the square')} onPointerDownCapture={() => { aims.current = onAim() }} onKeyDownCapture={() => { aims.current = true }}>{all.map((spot, nth) => {
    const { person, x, y, width, height } = spot
    return <button key={person} type="button" className="square-person" data-person={person} aria-disabled={!open} aria-label={tr('Person {number}', { number: nth + 1 })} style={{ left: x, top: y, width, height }} onClick={() => { if (aims.current) onPress(person) }}
      onPointerEnter={() => onPoint({ person, keys: false })} onPointerLeave={() => onPoint(null)} onBlur={() => onPoint(null)} onFocus={event => { onReach(spot); if (event.currentTarget.matches(':focus-visible')) onPoint({ person, keys: true }) }} />
  })}</div>
}
