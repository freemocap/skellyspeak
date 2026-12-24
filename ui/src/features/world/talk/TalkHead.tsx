import { useEffect, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { hasGap, toWrite } from '../../../domain/world/phrasebook'
import type { TalkMoment } from '../../../domain/world/talk'
import { earnedAfter, useWorldStore } from '../../../state/world/world'
import { Coins, Hearts } from '../Counters'
import { FirstWords } from '../FirstWords'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { Replies } from './Replies'
import { useTalk } from './useTalk'

/** The top of a conversation held in the village: the room it is held in, with whatever
 * the learner came for on the counter, who it is with, and how far it has got. */
export function TalkHead({ replies, moment, onWrite, onLeave }: {
  /** How often they have answered in this conversation. */
  replies: number
  moment: TalkMoment
  /** Puts a line into the message being written: all of it, or only its start. */
  onWrite: (text: string, whole: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const talk = useTalk(replies)
  const { heard, refresh } = useWorldStore()
  const [now] = useState(() => new Date())
  const [helping, setHelping] = useState(false)
  // A reply that was understood is paid the next time the village is read, and so is a whole visit.
  useEffect(() => { heard(replies); void refresh() }, [heard, refresh, replies])
  if (!talk) return null
  const { catalog, snapshot, visit, village, host, language, phrases, over, errand } = talk
  const earned = earnedAfter(snapshot, visit.since)
  return <header className="talk-top">
    <Room catalog={catalog} village={village} npc={host} now={now} speaking={moment.doing === 'speaking'} wanted={errand?.item} />
    <div className="talk-who">
      <Portrait look={host.look} id={host.id} speaking={moment.doing === 'speaking'} close scale={1} />
      <div className="talk-name">
        <strong><span lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</span>{host.romanizedName && <small>{host.romanizedName}</small>}</strong>
        <Hearts level={host.hearts} />
        <Replies said={replies} whole={host.visitReplies} />
      </div>
      {earned > 0 && <span key={earned} className="visit-earned" role="img" aria-label={tr('Earned on this visit: {count} coins', { count: earned })}><Coins amount={earned} gained /></span>}
      {phrases && language && <button type="button" className="world-button icon talk-words" aria-label={tr('First words')} title={tr('First words')} aria-expanded={helping} onClick={() => setHelping(!helping)}><Glyph name="book" /></button>}
    </div>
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
