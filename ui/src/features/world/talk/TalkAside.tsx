import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { hasGap, type Phrase } from '../../../domain/world/phrasebook'
import { overhead, type TalkMoment } from '../../../domain/world/talk'
import type { PhrasebookLine } from '../../../generated/contracts'
import { itemIcon } from '../art/icons'
import { choicePicture, wishPicture } from '../art/choices'
import { dish } from '../art/dishes'
import type { Sprite } from '../art/pixels'
import { Coins } from '../Counters'
import { FirstWords, pressing } from '../FirstWords'
import { Glyph, PixelArt } from '../PixelArt'
import { archetypeOf, calledIn, tierOf } from '../residents'
import { ScenePanel } from '../ScenePanel'
import { Leaving } from './Leaving'
import { SaidWords } from './SaidWords'
import { useTalk, type News, type Talk } from './useTalk'

/** The words that get anybody out of a line they cannot follow. */
const LOST = 'dont-understand'
/** And those for somebody who has just got free, who can say then what that is like. */
const RELIEF = 'congratulations'

const goodsPicture = new Map<string, Sprite>()
function pictureOf({ id, category }: { id: string; category: string }): Sprite {
  const art = goodsPicture.get(id) ?? itemIcon(id, category)
  goodsPicture.set(id, art)
  return art
}

/** What the learner could say next, right above the microphone: something that answers what was just
 * said to them, that asks for something or hands it over, or that takes leave. Nothing here does
 * anything by being pressed but give the learner the words for it. */
export function TalkAside({ replies, moment, onWrite, onLeave }: {
  replies: number
  moment: TalkMoment
  /** A line the learner has pressed: all of it, or only its start. */
  onWrite: (text: string, whole: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const [open, setOpen] = useState<'words' | 'bag' | null>(null)
  const talk = useTalk(replies, moment.mine?.turn ?? null)
  if (!talk) return null
  const { catalog, village, host, going, language, phrases, over, freed, charge, news, left, parting, errand, shelf, prices, bag } = talk
  const placeName = charge ? tr(tierOf(archetypeOf(catalog, charge.building.archetypeId), 1).name) : null
  const chargeBanner = charge && charge.gained > 0 && placeName && (
    <p key={`charge-${charge.building.slotId}-${charge.gained}`} className={charge.ready ? 'talk-news talk-charge ready' : 'talk-news talk-charge'} aria-live="polite">
      <Glyph name="bloom" scale={1} />
      <strong>
        {charge.ready
          ? tr('{place} is ready to open.', { place: placeName })
          : tr('Brambles loosened: {place} ({gone}/{all})', { place: placeName, gone: charge.gone, all: charge.all })}
      </strong>
      <span className="world-note">
        {charge.ready
          ? tr('Close the chat to push back the brambles.')
          : tr('+{count} charged', { count: charge.gained })}
      </span>
    </p>
  )
  const done = (news.length > 0 || chargeBanner) && <div className="talk-done">
    {chargeBanner}
    {news.map(one => <NewsLine key={one.kind === 'wish' ? one.id : one.deed.sequence} news={one} talk={talk} />)}
  </div>
  if (left) return <><SaidWords deeds={talk.deeds} />{done && <div className="talk-aside">{done}</div>}<Leaving key={left.sequence} words={left.words} coins={left.coins} doing={moment.doing} language={language} onLeave={onLeave} /></>

  const write = (text: string) => { onWrite(text, !hasGap(text)); setOpen(null) }
  /** One line, to be pressed instead of written. */
  const saying = (key: string, { text, romanized }: PhrasebookLine, sense: string, { art = null, kind = '', price = null, brings = null }: { art?: Sprite | null; kind?: string; price?: number | null; brings?: number | null } = {}) =>
    <li key={key}><button type="button" className={`world-button talk-line${kind}`} data-pictured={art ? '' : undefined} onClick={() => write(text)}>
      {art && <PixelArt art={art} scale={art.height < 16 ? 2 : 1} />}
      <span lang={language?.languageTag} dir={language?.direction}>{text}</span>
      <small>{[romanized, sense].filter(Boolean).join(' · ')}{price !== null && <Coins amount={price} small />}{brings !== null && <Coins amount={brings} signed small />}</small>
    </button></li>
  const phrase = (known: Phrase | undefined, more?: Parameters<typeof saying>[3]) => known && saying(known.id, known, tr(known.meaning), more)

  const beginning = ['absolute_zero', 'beginner'].includes(village.difficulty)
  // Whoever picks or builds has answers in front of them already, made for this very moment.
  const answered = moment.way === 'picked' || moment.way === 'built'
  const wish = errand?.sentence && saying('errand', errand.sentence, tr(errand.kind === 'give' ? 'Offer it: {item}' : 'Ask for it: {item}', { item: tr(errand.item.label) }), { art: pictureOf(errand.item) })
  const lines = [
    wish,
    ...over
      // The end of a visit is something to say as well.
      ? [freed && replies === going.replies && phrase(phrases?.phrase(RELIEF)), ...(phrases?.leaving ?? []).map(known => phrase(known, { kind: ' leaving', brings: parting }))]
      : beginning ? [
        ...shelf.filter(({ item }) => item !== errand?.item).map(({ item, sentence, price }) => saying(item.id, sentence, tr(item.label), { art: pictureOf(item), price })),
        // With whole sentences at hand, the beginning of one is no help.
        ...(answered ? [] : going.answers).map(id => phrases?.phrase(id)).map(known => known && (!errand?.sentence || !hasGap(known.text)) && phrase(known, { art: choicePicture(known.id), price: going.asksForWares ? prices.get(known.id) ?? null : null })),
        phrase(phrases?.phrase(LOST), { kind: ' lost' }),
      ] : [],
  ].filter(Boolean)

  const note = over ? freed && replies === going.replies ? tr('The brambles let go of {name}.', { name: calledIn(village.languageId, host, tr.locale) }) : tr('Stay as long as you like, and say goodbye when you go.') : lines.length > 0 ? tr('You could say') : null
  const said = overhead(moment).theirs
  const tools = bag.length > 0 || (beginning && phrases && language)
  if (!done && lines.length === 0 && !tools) return <SaidWords deeds={talk.deeds} />
  return <div className="talk-aside">
    <SaidWords deeds={talk.deeds} />
    {done}
    {/* Until there is something to answer, it all keeps its place. */}
    {(lines.length > 0 || tools) && <div className="talk-could" data-waiting={said === null && !over ? '' : undefined}>
      {note && <p className="world-note">{note}</p>}
      <ul className="talk-lines">
        {lines}
        {bag.length > 0 && <li><button type="button" className="world-button icon talk-words" aria-label={tr('Offer something from your bag')} title={tr('Offer something from your bag')} aria-expanded={open === 'bag'} onClick={() => setOpen(open === 'bag' ? null : 'bag')}><Glyph name="bag" /></button></li>}
        {beginning && phrases && language && <li><button type="button" className="world-button icon talk-words" aria-label={tr('First words')} title={tr('First words')} aria-expanded={open === 'words'} onClick={() => setOpen(open === 'words' ? null : 'words')}><Glyph name="book" /></button></li>}
      </ul>
    </div>}
    {open === 'words' && phrases && language && <div className="talk-drop">
      <ScenePanel label={tr('First words')} stays onClose={() => setOpen(null)} heading={<>
        <h2 className="world-heading">{tr('First words')}</h2>
        <p className="world-note">{pressing(tr, moment.way)}</p>
      </>}>
        <FirstWords phrases={phrases} language={language} varietyId={village.varietyId} onWrite={({ text }) => write(text)} />
      </ScenePanel>
    </div>}
    {open === 'bag' && <div className="talk-drop">
      <ScenePanel label={tr('In your bag')} stays onClose={() => setOpen(null)} heading={<>
        <h2 className="world-heading">{tr('In your bag')}</h2>
        <p className="world-note">{tr('To give something away, say so.')} {pressing(tr, moment.way)}</p>
      </>}>
        <ul className="talk-lines">{bag.map(({ item, sentence }) => saying(item.id, sentence, tr(item.label), { art: pictureOf(item) }))}</ul>
      </ScenePanel>
    </div>}
  </div>
}

/** What has come of what the learner just said. */
function NewsLine({ news, talk: { catalog } }: { news: News; talk: Talk }) {
  const tr = useI18n()
  if (news.kind === 'wish') {
    const picture = wishPicture(news.id, news.option)
    return picture && <p className="talk-news" role="status"><PixelArt art={picture} /><strong>{tr('New in the village')}</strong></p>
  }
  const { deed: { kind, itemId, price } } = news
  const good = catalog.templates.shop_items.find(item => item.id === itemId)
  const served = catalog.phrasebook.phrases.find(({ id }) => id === itemId)
  const [art, text] = kind === 'order'
    ? [dish(itemId), served && tr('In front of you: {item}', { item: tr(served.meaning) })]
    : [good ? pictureOf(good) : null, good && tr(kind === 'gift' ? 'You gave away: {item}' : 'In your bag: {item}', { item: tr(good.label) })]
  return text && <p className="talk-news" role="status">
    {art && <PixelArt art={art} />}<strong>{text}</strong>
    {kind === 'gift' ? <Coins amount={catalog.behavioralShaping.economy_rewards.coins_per_gift} signed /> : price > 0 ? <Coins amount={-price} signed /> : <span className="world-note">{tr('On the house')}</span>}
  </p>
}
