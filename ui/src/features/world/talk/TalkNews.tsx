import { useI18n } from '../../../components/localization/i18n'
import { wishPicture } from '../art/choices'
import { dish } from '../art/dishes'
import { Coins } from '../Counters'
import { Glyph, PixelArt } from '../PixelArt'
import { archetypeOf, calledIn, tierOf } from '../residents'
import { pictureOf } from './goods'
import { SaidWords } from './SaidWords'
import { useHeldTalk, type News, type Talk } from './useTalk'

/** What has come of the last message, right under it: something that changed hands, something new in the village,
 * brambles that let go. */
export function TalkNews() {
  const tr = useI18n()
  const talk = useHeldTalk()
  if (!talk) return null
  const { catalog, village, host, going, deeds, replies, freed, charge, news } = talk
  const place = charge && tr(tierOf(archetypeOf(catalog, charge.building.archetypeId), 1).name)
  const lines = [
    charge?.now && place && <p key={`charge ${charge.gained}`} className="talk-news talk-charge" data-ready={charge.ready || undefined}><Glyph name="bloom" />
      <strong>{charge.ready ? tr('{place} is ready to open.', { place }) : tr('{place}: {gone} of {all} brambles gone', { place, gone: charge.gone, all: charge.all })}</strong></p>,
    freed && replies === going.replies && <p key="freed" className="talk-news"><Glyph name="bloom" /><strong>{tr('The brambles let go of {name}.', { name: calledIn(village.languageId, host, tr.locale) })}</strong></p>,
    ...news.map(one => <NewsLine key={one.kind === 'wish' ? one.id : one.deed.sequence} news={one} talk={talk} />),
  ].filter(Boolean)
  return <><SaidWords deeds={deeds} />{lines.length > 0 && <div className="talk-done" role="status">{lines}</div>}</>
}

function NewsLine({ news, talk: { catalog } }: { news: News; talk: Talk }) {
  const tr = useI18n()
  if (news.kind === 'wish') {
    const picture = wishPicture(news.id, news.option)
    return picture && <p className="talk-news"><PixelArt art={picture} /><strong>{tr('New in the village')}</strong></p>
  }
  const { deed: { kind, itemId, price } } = news
  const good = catalog.templates.shop_items.find(item => item.id === itemId)
  const served = catalog.phrasebook.phrases.find(({ id }) => id === itemId)
  const [art, text] = kind === 'order'
    ? [dish(itemId), served && tr('In front of you: {item}', { item: tr(served.meaning) })]
    : [good ? pictureOf(good) : null, good && tr(kind === 'gift' ? 'You gave away: {item}' : 'In your bag: {item}', { item: tr(good.label) })]
  return text && <p className="talk-news">
    {art && <PixelArt art={art} />}<strong>{text}</strong>
    {kind === 'gift' ? <Coins amount={catalog.behavioralShaping.economy_rewards.coins_per_gift} signed /> : price > 0 ? <Coins amount={-price} signed /> : <span className="world-note">{tr('On the house')}</span>}
  </p>
}
