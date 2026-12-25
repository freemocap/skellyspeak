import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { hasGap, toWrite } from '../../../domain/world/phrasebook'
import type { TalkMoment } from '../../../domain/world/talk'
import { earningsAfter, useWorldStore } from '../../../state/world/world'
import { FirstWords } from '../FirstWords'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'
import { Room } from '../Room'
import { calledIn, goingOn } from '../residents'
import { ScenePanel } from '../ScenePanel'
import { Friendship, Replies, ThornsLeft } from '../Signs'
import { useTalk } from './useTalk'

/** The top of a conversation held in the village: the room it is held in, with whatever
 * the learner came for on the counter, who it is with, and how far it has got. */
export function TalkHead({ replies, moment, tools, whole, expanded, onExpand, onWrite, onLeave }: {
  /** How often they have answered in this conversation. */
  replies: number
  moment: TalkMoment
  /** What the chat itself keeps at hand up here: its settings, and its points where they fit. */
  tools: ReactNode
  /** Its window is a phone's whole screen: their face then stands for the room they are in. */
  whole: boolean
  /** Its window is spread over the village. */
  expanded: boolean
  onExpand: () => void
  /** Puts a line into the message being written: all of it, or only its start. */
  onWrite: (text: string, whole: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const talk = useTalk(replies)
  const { heard, refresh } = useWorldStore()
  const [now] = useState(() => new Date())
  const [helping, setHelping] = useState(false)
  // What a reply brings is counted the next time the village is read, and so is a whole visit.
  useEffect(() => { heard(replies); void refresh() }, [heard, refresh, replies])
  if (!talk) return null
  const { catalog, snapshot, visit, village, host, language, phrases, over, errand } = talk
  const policy = catalog.behavioralShaping
  const name = calledIn(village.languageId, host, tr.locale)
  return <header className="talk-top">
    {!whole && <Room catalog={catalog} village={village} npc={host} now={now} speaking={moment.doing === 'speaking'} wanted={errand?.item} />}
    <div className="talk-who">
      <Portrait look={host.look} id={host.id} speaking={moment.doing === 'speaking'} close scale={whole ? 2 : 1} />
      <div className="talk-name">
        <strong><span lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</span>{host.romanizedName && <small>{host.romanizedName}</small>}</strong>
        <Friendship npc={host} name={name} policy={policy} />
        <Replies said={replies} whole={host.visitReplies} understood={host.visitUnderstood} earned={earningsAfter(snapshot, visit.since)} name={name} policy={policy} difficulty={village.difficulty} />
        <p className="talk-scene">{goingOn(village, host, tr)}</p>
      </div>
      <div className="talk-tools">
        {phrases && language && <button type="button" className="world-button icon talk-words" aria-label={tr('First words')} title={tr('First words')} aria-expanded={helping} onClick={() => setHelping(!helping)}><Glyph name="book" /></button>}
        {tools}
      </div>
      <div className="talk-hedge"><ThornsLeft village={village} npc={host} name={name} catalog={catalog} hedge /></div>
    </div>
    {!whole && <button type="button" className="world-button icon talk-expand" aria-pressed={expanded} aria-label={tr('Expand the conversation')} title={expanded ? tr('Make it smaller') : tr('Make it larger')} onClick={onExpand}><Glyph name={expanded ? 'shrink' : 'grow'} /></button>}
    <button type="button" className="world-button icon scene-panel-close" aria-label={over ? tr('Say goodbye') : tr('Back to {village}', { village: village.name })} title={tr('Back to {village}', { village: village.name })} onClick={onLeave}><Glyph name="cross" /></button>
    {helping && phrases && language && <div className="talk-drop">
      <ScenePanel label={tr('First words')} stays onClose={() => setHelping(false)} heading={<>
        <h2 className="world-heading">{tr('First words')}</h2>
        <p className="world-note">{tr('Press a line to write it in your message.')}</p>
      </>}>
        <FirstWords phrases={phrases} language={language} varietyId={village.varietyId} onWrite={({ text }) => { onWrite(toWrite(text), !hasGap(text)); setHelping(false) }} />
      </ScenePanel>
    </div>}
  </header>
}
