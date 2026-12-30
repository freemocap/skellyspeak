import { useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { LookingUpContext } from '../../../components/reading/looking-up'
import type { Phrase } from '../../../domain/world/phrasebook'
import { dish } from '../art/dishes'
import { LineRow } from '../lines/Line'
import { PhraseLine } from '../PhraseLine'
import { Glyph, PixelArt } from '../PixelArt'
import type { Standing } from './counter'
import type { Lines } from './goods'

/** After so many trays that were not theirs a guest shows what they mean. */
const SHOWS_AFTER = 2
/** So far it stays away from the edge of the picture. */
const EDGE = 8

/** Whether what somebody has ordered is there to read: for whoever wants the words, and for everybody once something else was
 * brought. Side by side there is only room for one who speaks. */
export const canRead = ({ misses }: Standing, words: boolean, busy: boolean, speaking: boolean) => (words || misses > 0) && (!busy || speaking || misses > 0)

/** What somebody at the counter says, over their head, and the place to press to bring them the tray. It is a line like any other:
 * its words open, and what it means and how it is read stand with it as far as somebody wants that. */
export function Bubble({ standing, x, y, lines: { language, varietyId, about, help: { shown } }, speaking, busy, words, thanks, canHand, onAgain, onHand }: {
  standing: Standing
  /** Where their head is, in the picture's own place. */
  x: number
  y: number
  lines: Lines
  speaking: boolean
  /** Others stand beside them, so there is less room. */
  busy: boolean
  words: boolean
  /** How people here say thank you. */
  thanks: Phrase | null
  canHand: boolean
  onAgain: () => void
  onHand: () => void
}) {
  const tr = useI18n()
  const { guest, mood, misses } = standing, line = { text: guest.text, varietyId }
  const name = guest.who.romanizedName ?? guest.who.name
  /** The card of one of their words is open. What they have said stays there for that long. */
  const [looks, setLooks] = useState(false)
  const outer = useContext(LookingUpContext)
  const lookingUp = useMemo(() => outer && { ...outer, reads: (open: boolean) => { setLooks(open); outer.reads?.(open) } }, [outer])
  // It stands over their head, and moves aside where the picture ends. The tail stays where they are.
  const bubble = useRef<HTMLDivElement>(null)
  const [aside, setAside] = useState(0)
  useLayoutEffect(() => {
    const box = bubble.current, room = box?.offsetParent
    if (!box || !room) return
    const place = () => { const half = box.offsetWidth / 2 + EDGE; setAside(Math.round(Math.max(half, Math.min(room.clientWidth - half, x)) - x)) }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(box); watch.observe(room)
    return () => watch.disconnect()
  }, [x])
  return <LookingUpContext value={lookingUp}>
    <button type="button" className="cafe-guest" style={{ left: x, top: y }} disabled={!canHand || mood === 'glad'} aria-label={tr('Give it to {name}', { name })} title={tr('Give it to {name}', { name })} onClick={onHand} />
    <div ref={bubble} className="cafe-bubble" style={{ left: x + aside, top: y, '--bubble-tail': `${-aside}px` } as CSSProperties} data-mood={mood} data-speaking={speaking ? '' : undefined} data-busy={busy ? '' : undefined}>
      {/* It was something else that they wanted. */}
      {mood === 'puzzled' && <span className="cafe-no" role="img" aria-label={tr('Not that')}><Glyph name="cross" /></span>}
      {mood === 'glad' ? thanks ? <PhraseLine line={thanks} meaning={tr(thanks.meaning)} language={language} varietyId={varietyId} shown={shown} voice={null} /> : <b>♥</b> : <>
        <button type="button" className="cafe-again" aria-label={tr('Hear {name} again', { name })} title={tr('Hear it again')} onClick={onAgain}>
          {speaking ? <span className="cafe-bars" aria-hidden="true">{Array.from({ length: 5 }, (_, nth) => <i key={nth} />)}</span> : <Glyph name="voice" />}
        </button>
        {/* Their own voice is the key beside it. */}
        {canRead(standing, words, busy, speaking || looks) && <LineRow line={line} about={about(line)} shown={shown} language={language} voice={null} />}
        {misses >= SHOWS_AFTER && <Wants wants={guest.wants} />}
      </>}
    </div>
  </LookingUpContext>
}

/** An order in pictures. */
export function Wants({ wants }: { wants: Standing['guest']['wants'] }) {
  const tr = useI18n()
  return <span className="cafe-wants" role="img" aria-label={tr('What they want')}>
    {wants.flatMap(({ good, count }) => Array.from({ length: count }, (_, nth) => { const art = dish(good); return art ? [<PixelArt key={`${good}-${nth}`} art={art} />] : [] })).flat()}
  </span>
}
