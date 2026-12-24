import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { hasGap, openerSaid, toWrite, type Phrase } from '../../../domain/world/phrasebook'
import { overhead, type TalkMoment } from '../../../domain/world/talk'
import type { ShopItemArchetype } from '../../../generated/contracts'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { useWorldStore } from '../../../state/world/world'
import { Coins } from '../Counters'
import { ItemPicture } from '../town/Goods'
import { useTalk } from './useTalk'

/** What the learner could do next, right above the microphone: take their leave once the
 * goodbye has been said, buy what they came for once they were understood, or say one of
 * the first words that fits what was just said to them. */
export function TalkAside({ replies, moment, onWrite, onLeave }: {
  replies: number
  moment: TalkMoment
  onWrite: (text: string, whole: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const { busy, buyItem } = useWorldStore()
  const [taken, setTaken] = useState<{ item: ShopItemArchetype; conversationId: string } | null>(null)
  const talk = useTalk(replies)
  if (!talk) return null
  const { snapshot, visit, village, host, language, phrases, over, errand } = talk
  if (errand?.understood) {
    const { item, price } = errand
    const label = tr(item.label)
    const short = price - snapshot.coinBalance
    return <div className="talk-aside talk-deal">
      <ItemPicture item={item} scale={1} />
      <strong>{label}</strong>
      {short > 0 ? <span className="world-note">{tr('{count} more coins for: {place}', { count: short, place: label })}</span>
        : <button type="button" className="world-button primary" disabled={busy} aria-label={tr('Buy it: {item}, {count} coins', { item: label, count: price })}
            onClick={() => void buyItem(village.id, item.id, 'target_language').then(bought => { if (bought) { setTaken({ item, conversationId: visit.conversationId }); playEffect({ kind: 'bought' }) } })}>{tr('Buy')}<Coins amount={price} /></button>}
    </div>
  }
  if (over) return <div className="talk-aside talk-deal">
    <span className="world-note">{tr('Or stay and talk as long as you like.')}</span>
    <button type="button" className="world-button primary" onClick={onLeave}>{tr('Say goodbye')}</button>
  </div>
  if (taken?.conversationId === visit.conversationId) return <div className="talk-aside talk-deal" role="status"><ItemPicture item={taken.item} scale={1} /><strong>{tr('In your bag: {item}', { item: tr(taken.item.label) })}</strong></div>
  if (!phrases || !language || !['absolute_zero', 'beginner'].includes(village.difficulty)) return null

  const said = overhead(moment).theirs
  const opener = said === null ? null : openerSaid(phrases, host.displayName, said)
  const fitting: readonly Phrase[] = opener?.answers ?? phrases.lost
  const lines = [
    ...errand?.sentence ? [{ ...errand.sentence, id: 'request', sense: tr('Ask for it: {item}', { item: tr(errand.item.label) }) }] : [],
    // With the whole sentence at hand, its beginning is no help.
    ...fitting.filter(phrase => !errand?.sentence || !hasGap(phrase.text)).map(phrase => ({ ...phrase, sense: tr(phrase.meaning) })),
  ]
  // Until there is something to answer, they keep their place.
  return <div className="talk-aside" data-waiting={said === null ? '' : undefined}>
    <p className="world-note">{tr('You could say')}</p>
    <ul className="talk-lines">
      {lines.map(({ id, text, romanized, sense }) => <li key={id}><button type="button" className="world-button talk-line" onClick={() => onWrite(toWrite(text), !hasGap(text))}>
        <span lang={language.languageTag} dir={language.direction}>{text}</span>
        <small>{[romanized, sense].filter(Boolean).join(' · ')}</small>
      </button></li>)}
    </ul>
  </div>
}
