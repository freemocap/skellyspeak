import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { UnannotatedText } from '../../../components/reading/UnannotatedText'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { dish } from '../art/dishes'
import { Glyph, PixelArt } from '../PixelArt'
import type { Standing } from './counter'

/** After so many trays that were not theirs a guest shows what they mean. */
const SHOWS_AFTER = 2
/** So far it stays away from the edge of the picture. */
const EDGE = 8

/** What somebody at the counter says, over their head, and the place to press to bring them the tray. The words are there to
 * read for whoever wants them, and for everybody once something else was brought. */
export function Bubble({ standing: { guest, mood, misses }, x, y, language, speaking, busy, words, thanks, canHand, onAgain, onHand }: {
  standing: Standing
  /** Where their head is, in the picture's own place. */
  x: number
  y: number
  language: LanguageInfo
  speaking: boolean
  /** Others stand beside them, so there is less room. */
  busy: boolean
  words: boolean
  /** How people here say thank you. */
  thanks: string | null
  canHand: boolean
  onAgain: () => void
  onHand: () => void
}) {
  const tr = useI18n()
  const speech = { lang: language.languageTag, dir: language.direction }
  const name = guest.who.romanizedName ?? guest.who.name
  const reads = words || misses > 0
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
  return <>
    <button type="button" className="cafe-guest" style={{ left: x, top: y }} disabled={!canHand || mood === 'glad'} aria-label={tr('Give it to {name}', { name })} title={tr('Give it to {name}', { name })} onClick={onHand} />
    <div ref={bubble} className="cafe-bubble" style={{ left: x + aside, top: y, '--bubble-tail': `${-aside}px` } as CSSProperties} data-mood={mood} data-speaking={speaking ? '' : undefined} data-busy={busy ? '' : undefined}>
      {mood === 'glad' ? <b {...speech}>{thanks ?? '♥'}</b> : <>
        <button type="button" className="cafe-again" aria-label={tr('Hear {name} again', { name })} title={tr('Hear it again')} onClick={onAgain}>
          {speaking ? <span className="cafe-bars" aria-hidden="true">{Array.from({ length: 5 }, (_, nth) => <i key={nth} />)}</span> : <Glyph name="voice" />}
        </button>
        {reads && (!busy || speaking || misses > 0) && <p {...speech}><UnannotatedText inline source={{ text: guest.text, start: 0 }} text={guest.text} /></p>}
        {misses >= SHOWS_AFTER && <Wants wants={guest.wants} />}
      </>}
    </div>
  </>
}

/** An order in pictures. */
function Wants({ wants }: { wants: Standing['guest']['wants'] }) {
  const tr = useI18n()
  return <span className="cafe-wants" role="img" aria-label={tr('What they want')}>
    {wants.flatMap(({ good, count }) => Array.from({ length: count }, (_, nth) => { const art = dish(good); return art ? [<PixelArt key={`${good}-${nth}`} art={art} />] : [] })).flat()}
  </span>
}
