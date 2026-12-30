import { useContext, useState, type ReactNode } from 'react'
import { IdeasKey } from '../../../components/controls/IdeasKey'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../components/localization/i18n'
import { LineToSay } from '../../../components/reading/LineToSay'
import { LINE_USES, type TakeLine } from '../../../domain/conversation/answer-ways'
import { aloud, hasGap, type Phrase } from '../../../domain/world/phrasebook'
import { overhead, type TalkMoment } from '../../../domain/world/talk'
import type { PhrasebookLine } from '../../../generated/contracts'
import { ShownHelp, useLineHelpStore } from '../../../state/settings/line-help'
import { choicePicture } from '../art/choices'
import type { Sprite } from '../art/pixels'
import { Coins } from '../Counters'
import { FirstWords } from '../FirstWords'
import { Glyph, PixelArt } from '../PixelArt'
import { ScenePanel } from '../ScenePanel'
import { pictureOf } from './goods'
import { TalkSheet } from './TalkSheet'
import { useHeldTalk } from './useTalk'

/** The words that get anybody out of a line they cannot follow. */
const LOST = 'dont-understand'
/** And those for somebody who has just got free, who can say then what that is like. */
const RELIEF = 'congratulations'

/** What could be said at this moment, as far as there is something. */
function sayable(talk: ReturnType<typeof useHeldTalk>, moment: TalkMoment) {
  // Until there is something to answer, there is nothing to say either.
  if (!talk || talk.left || (overhead(moment).theirs === null && !talk.over)) return null
  const { going, replies, language, phrases, over, freed, errand, shelf, bag } = talk
  const beginning = ['absolute_zero', 'beginner'].includes(talk.village.difficulty)
  // Whoever picks or builds has answers in front of them already, made for this very moment.
  const answered = moment.way === 'picked' || moment.way === 'built'
  const known = (id: string) => phrases?.phrase(id) ?? null
  const could = {
    errand: errand?.sentence ? errand : null,
    relief: over && freed && replies === going.replies ? known(RELIEF) : null,
    // The talk goes on for as long as the learner likes, so taking leave is one thing to say among others.
    leaving: over ? phrases?.leaving ?? [] : [],
    shelf: !over && beginning ? shelf.filter(({ item }) => item !== errand?.item) : [],
    // With whole sentences at hand, the beginning of one is no help.
    answers: beginning && !answered ? (over ? going.onward : going.answers).map(known).filter(phrase => phrase !== null && (!errand?.sentence || !hasGap(phrase.text))) as Phrase[] : [],
    lost: beginning ? known(LOST) : null,
    bag, book: beginning && phrases !== null && language !== null,
  }
  return could.errand || could.relief || could.leaving.length || could.shelf.length || could.answers.length || could.lost || bag.length || could.book ? could : null
}

/** Unfolds what could be said, above the answer. It is there as long as there is something, and once it is unfolded the
 * switches for what stands with each line are beside it. */
export function TalkIdeas({ moment, written = false, help = null }: {
  moment: TalkMoment
  /** Whole answers can be written for what was just said, whatever the level. */
  written?: boolean
  help?: ReactNode
}) {
  const { ideas, show } = useLineHelpStore()
  const talk = useHeldTalk(), could = sayable(talk, moment)
  if (!could && !(written && talk && !talk.left)) return null
  return <><IdeasKey open={ideas} onToggle={() => show({ ideas: !ideas })} />
    {(ideas || could?.errand) && help}</>
}

/** What the learner could say next, for whoever has unfolded it: whole answers to what was just said to them, short ones,
 * something that asks for a thing or hands it over, and once the story has been told, that takes leave. Folded up, only what
 * there is to do is left: the words for what they came for. Every line can be heard and its words looked up, and the button
 * at its end takes it for the next message. */
export function TalkLines({ moment, written = null, onWrite }: {
  moment: TalkMoment
  /** The whole answers, which are written for the moment. After a goodbye nobody needs them. */
  written?: ReactNode
  /** A line the learner has taken. */
  onWrite: TakeLine
}) {
  const tr = useI18n()
  const shown = useContext(ShownHelp)
  const unfolded = useLineHelpStore(state => state.ideas)
  const [open, setOpen] = useState<'words' | 'bag' | null>(null)
  const talk = useHeldTalk(), could = sayable(talk, moment)
  if (!talk || talk.left) return null
  if (!could || (!unfolded && !could.errand)) return written
  const { village, going, language, phrases, parting, prices } = talk, { bag, book } = could

  const write = ({ text, romanized }: PhrasebookLine, meaning: string) => { onWrite(text, !hasGap(text), { romanized, meaning }); setOpen(null) }
  const use = LINE_USES[moment.way]
  /** One line, to be said, written or sent instead of made. */
  const saying = (key: string, line: PhrasebookLine, sense: string, { art = null, kind = '', price = null, brings = null }: { art?: Sprite | null; kind?: string; price?: number | null; brings?: number | null } = {}) =>
    <li key={key} className={`talk-line${kind}`} data-pictured={art ? '' : undefined}>
      {art && <PixelArt art={art} scale={art.height < 16 ? 2 : 1} />}
      <LineToSay text={line.text} aloud={aloud(line.text)} about={{ romanized: line.romanized, meaning: sense }} shown={shown} lang={language?.languageTag} dir={language?.direction} />
      {price !== null && <Coins amount={price} small />}{brings !== null && <Coins amount={brings} signed small />}
      <button type="button" className="talk-say" aria-label={tr('Say: {text}', { text: line.text })} title={tr(use.about)} onClick={() => write(line, sense)}><ToolbarIcon name={use.icon} size={16} /></button>
    </li>
  const phrase = (known: Phrase, more?: Parameters<typeof saying>[3]) => saying(known.id, known, tr(known.meaning), more)

  const { errand } = could
  const lost = unfolded && could.lost && phrase(could.lost, { kind: ' lost' })
  const lines = [
    errand?.sentence && saying('errand', errand.sentence, tr(errand.kind === 'give' ? 'Offer it: {item}' : 'Ask for it: {item}', { item: tr(errand.item.label) }), { art: pictureOf(errand.item) }),
    unfolded && could.relief && phrase(could.relief),
    // Right under the whole answers there is a way out for whoever has not followed. The short ones can be scrolled to.
    written && lost,
    ...(unfolded ? could.shelf : []).map(({ item, sentence, price }) => saying(item.id, sentence, tr(item.label), { art: pictureOf(item), price })),
    ...(unfolded ? could.answers : []).map(known => phrase(known, { art: choicePicture(known.id), price: going.asksForWares ? prices.get(known.id) ?? null : null })),
    !written && lost,
    ...(unfolded ? could.leaving : []).map(known => phrase(known, { kind: ' leaving', brings: parting })),
  ].filter(Boolean)
  const drawer = (kind: 'words' | 'bag', name: string, glyph: 'book' | 'bag') =>
    <li><button type="button" className="world-button icon talk-words" aria-label={name} title={name} aria-expanded={open === kind} onClick={() => setOpen(open === kind ? null : kind)}><Glyph name={glyph} /></button></li>
  return <>{written}<div className="talk-could">
    <ul className="talk-lines" aria-label={tr('You could say')}>
      {lines}
      {unfolded && bag.length > 0 && drawer('bag', tr('Offer something from your bag'), 'bag')}
      {unfolded && book && drawer('words', tr('First words'), 'book')}
    </ul>
    {open === 'words' && book && phrases && language && <TalkSheet>
      <ScenePanel label={tr('First words')} stays onClose={() => setOpen(null)} heading={<h2 className="world-heading">{tr('First words')}</h2>}>
        <FirstWords phrases={phrases} language={language} varietyId={village.varietyId} use={use} onWrite={phrase => write(phrase, tr(phrase.meaning))} />
      </ScenePanel>
    </TalkSheet>}
    {open === 'bag' && <TalkSheet>
      <ScenePanel label={tr('In your bag')} stays onClose={() => setOpen(null)} heading={<h2 className="world-heading">{tr('In your bag')}</h2>}>
        <ul className="talk-lines">{bag.map(({ item, sentence }) => saying(item.id, sentence, tr(item.label), { art: pictureOf(item) }))}</ul>
      </ScenePanel>
    </TalkSheet>}
  </div></>
}
