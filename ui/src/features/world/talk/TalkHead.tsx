import { useEffect, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { TalkMoment } from '../../../domain/world/talk'
import { useWorldStore } from '../../../state/world/world'
import { propPicture } from '../art/interiors'
import { Glyph, PixelArt } from '../PixelArt'
import { Portrait } from '../Portrait'
import { calledIn } from '../residents'
import { ThornsLeft } from '../Signs'
import { useTalk } from './useTalk'

/** The top of a conversation held in the village, one low band: who it is with, what it is about,
 * and the thorns that are left where somebody is stuck. Everything else about the two of them is on
 * the card they were met with. */
export function TalkHead({ replies, moment, tools, whole, expanded, onExpand, onLeave }: {
  /** How often they have answered in this conversation. */
  replies: number
  moment: TalkMoment
  /** What the chat itself keeps at hand up here: its settings. */
  tools: ReactNode
  /** Its window is a phone's whole screen. */
  whole: boolean
  /** Its window is spread over the village. */
  expanded: boolean
  onExpand: () => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const talk = useTalk(replies)
  const { heard, refresh } = useWorldStore()
  // What a reply brings is counted the next time the village is read, and so is a whole visit.
  useEffect(() => { heard(replies); void refresh() }, [heard, refresh, replies])
  if (!talk) return null
  const { catalog, village, host, language, phrases, about, shows, rescue, freed } = talk
  const name = calledIn(village.languageId, host, tr.locale)
  return <header className="talk-top">
    <span className="talk-face"><Portrait look={host.look} id={host.id} speaking={moment.doing === 'speaking'} close scale={1} />
      {moment.doing === 'puzzled' && <span className="talk-puzzled" data-turned={language?.direction === 'rtl' || undefined}><Glyph name="puzzled" /></span>}</span>
    <div className="talk-about">
      <strong><span lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</span>{host.romanizedName && <small>{host.romanizedName}</small>}{rescue && !freed && <ThornsLeft village={village} npc={host} name={name} catalog={catalog} hedge />}</strong>
      <p>{tr(about, { name })}</p>
    </div>
    <div className="talk-tools">
      {/* On a phone the room is out of sight, and so is what they are talking about. */}
      {whole && shows.map(id => {
        const word = phrases?.things[id]
        const called = word && [word.text, word.romanized, tr(word.meaning)].filter(Boolean).join(' · ')
        return <span key={id} className="talk-thing" role="img" aria-label={called} title={called}><PixelArt art={propPicture(id)} scale={1} /></span>
      })}
      {tools}
      {!whole && <button type="button" className="world-button icon talk-expand" aria-pressed={expanded} aria-label={tr('Expand the conversation')} title={expanded ? tr('Make it smaller') : tr('Make it larger')} onClick={onExpand}><Glyph name={expanded ? 'shrink' : 'grow'} /></button>}
      <button type="button" className="world-button icon talk-leave" aria-label={tr('Back to {village}', { village: village.name })} title={tr('Back to {village}', { village: village.name })} onClick={onLeave}><Glyph name="cross" /></button>
    </div>
  </header>
}
