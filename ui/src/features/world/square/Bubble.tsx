import type { CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { Glyph } from '../PixelArt'
import type { Tail } from './spots'

/** So many coins there are, and some of them may be gone already. */
interface Pays { most: number; now: number }
/** How wide it is, and so far it stays away from the edge of the picture, in CSS pixels. */
const [WIDE, EDGE] = [84, 6]

/** Beside whoever is looking for somebody: bars that move while they speak, and else the key to hear them again, with the coins that are
 * there for finding that person. What they say is not in it, because that is for the ear. */
export function Bubble({ tail: { x, y, beside }, pays, speaking, waits, onAgain }: {
  tail: Tail
  pays: Pays
  speaking: boolean
  /** Their voice is still on its way. */
  waits: boolean
  onAgain: () => void
}) {
  const tr = useI18n(), left = beside ? x : Math.max(WIDE / 2 + EDGE, x)
  return <button type="button" className="square-bubble" style={{ left, top: y, width: WIDE, '--bubble-tail': `${x - left}px` } as CSSProperties} data-beside={beside ? '' : undefined} data-waits={waits ? '' : undefined} disabled={waits}
    aria-label={tr('Hear it again')} title={tr('Hear it again')} onClick={onAgain}>
    {waits ? <span className="pondering" aria-hidden="true"><i /><i /><i /></span> : speaking ? <span className="cafe-bars" aria-hidden="true">{Array.from({ length: 7 }, (_, nth) => <i key={nth} />)}</span> : <Glyph name="voice" />}
    <span className="square-stake" aria-hidden="true">{Array.from({ length: pays.most }, (_, nth) => <i key={nth} data-gone={!waits && nth >= pays.now ? '' : undefined}><Glyph name="coin" scale={1} /></i>)}</span>
  </button>
}
