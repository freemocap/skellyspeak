import { useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import type { TalkMoment } from '../../../domain/world/talk'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { useWorldStore } from '../../../state/world/world'
import { Glyph } from '../PixelArt'
import { PaceGauge } from '../pace/PaceGauge'
import { Portrait } from '../Portrait'
import { calledIn } from '../residents'
import { ThornsLeft } from '../Signs'
import { useHeldTalk } from './useTalk'

/** The top of a conversation held in the village, one thin row at any width: who it is with, the brambles that are
 * left, and how hard it is. What it is about is its first line, and everything else about the two of them is on the
 * card they were met with. */
export function TalkHead({ replies, moment, tools, whole, expanded, onExpand, onLeave }: {
  /** How often they have answered in this conversation. */
  replies: number
  moment: TalkMoment
  /** What the chat itself keeps at hand up here: its settings. */
  tools: ReactNode
  /** Its window is a phone's whole screen, which leaves nothing to spread it over. */
  whole: boolean
  /** Its window is spread over the village. */
  expanded: boolean
  onExpand: () => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const talk = useHeldTalk()
  const heard = useWorldStore(state => state.heard)
  // What a reply brings is counted the next time the village is read. The chat reads it, once the voice has begun.
  useEffect(() => { heard(replies) }, [heard, replies])
  // Chime right when a visible charge lands in the chat header, instead of playing unseen sounds behind it.
  const charged = useRef<{ conversation: string; gained: number }>({ conversation: '', gained: 0 })
  const conversationId = talk?.visit.conversationId ?? ''
  const gained = talk?.charge?.gained ?? 0
  useEffect(() => {
    if (!conversationId) return
    if (charged.current.conversation !== conversationId) {
      charged.current = { conversation: conversationId, gained }
      return
    }
    if (gained > charged.current.gained) playEffect({ kind: 'drip' })
    charged.current.gained = gained
  }, [conversationId, gained])
  if (!talk) return null
  const { catalog, village, host, going, language, languageId, pace, charge } = talk
  const name = calledIn(languageId, host, tr.locale)
  return <header className="talk-top one-row">
    <span className="talk-face"><Portrait look={host.look} id={host.id} speaking={moment.doing === 'speaking'} close scale={1} />
      {moment.doing === 'puzzled' && <span className="talk-puzzled" data-turned={language?.direction === 'rtl' || undefined}><Glyph name="puzzled" /></span>}</span>
    <strong className="talk-name"><OwnName lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</OwnName>{host.romanizedName && <small>{host.romanizedName}</small>}</strong>
    {charge && <ThornsLeft village={village} npc={host} place={charge.building} name={name} catalog={catalog} hedge />}
    <div className="talk-tools">
      <PaceGauge pace={pace} talk={going} quick />
      {tools}
      {!whole && <button type="button" className="world-button icon talk-expand" aria-pressed={expanded} aria-label={tr('Expand the conversation')} title={expanded ? tr('Make it smaller') : tr('Make it larger')} onClick={onExpand}><Glyph name={expanded ? 'shrink' : 'grow'} /></button>}
      <button type="button" className="world-button icon talk-leave" aria-label={tr('Back to {village}', { village: village.name })} title={tr('Back to {village}', { village: village.name })} onClick={onLeave}><Glyph name="cross" /></button>
    </div>
  </header>
}
