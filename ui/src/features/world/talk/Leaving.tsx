import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { TalkMoment } from '../../../domain/world/talk'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { Coins } from '../Counters'
import { LineRow } from '../lines/Line'
import { Glyph } from '../PixelArt'
import { useHeldTalk, type Talk } from './useTalk'

/** How long it is quiet, after their goodbye has been read or heard, before the learner walks away. */
export const PARTING_MS = 4200
/** It has just been said by the learner, who knows what it means. */
const WORDS: Shown = { meanings: false, sounds: false }
const nothing = () => {}

/** The learner has said goodbye: their own words, which open and can be heard, what they are worth, and both ways on right there. If
 * nothing is pressed the talk ends by itself, once whoever they talked with has finished speaking. */
export function Leaving({ doing, onLeave }: { doing: TalkMoment['doing']; onLeave: () => void }) {
  const talk = useHeldTalk()
  return talk?.left ? <Goodbye key={talk.left.sequence} left={talk.left} language={talk.language} varietyId={talk.village.varietyId} doing={doing} onLeave={onLeave} /> : null
}

function Goodbye({ left: { words, coins }, doing, language, varietyId, onLeave }: { left: NonNullable<Talk['left']>; doing: TalkMoment['doing']; language: Talk['language']; varietyId: string; onLeave: () => void }) {
  const tr = useI18n()
  const [staying, setStaying] = useState(false)
  /** The card of one of the words is open. Nobody walks away from it. */
  const [looked, setLooked] = useState(false)
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: setLooked }), [])
  const leave = useRef(onLeave)
  leave.current = onLeave
  const waits = doing !== null || staying || looked
  useEffect(() => playEffect({ kind: 'bloom' }), [])
  useEffect(() => {
    if (waits) return
    const timer = setTimeout(() => leave.current(), PARTING_MS)
    return () => clearTimeout(timer)
  }, [waits])
  return <div className="talk-leaving" role="status">
    <span className="talk-said"><Glyph name="home" />{language && <LookingUpContext value={lookingUp}><LineRow line={{ text: words, varietyId }} shown={WORDS} language={language} /></LookingUpContext>}{coins > 0 && <Coins amount={coins} signed />}</span>
    <span className="talk-ways-on">
      <button type="button" className="world-button" onClick={onLeave}>{tr('End conversation')}</button>
      {!staying && <button type="button" className="world-button" onClick={() => setStaying(true)}>{tr('Keep talking')}</button>}
    </span>
    {!waits && <span className="talk-parting" aria-hidden="true" style={{ animationDuration: `${PARTING_MS}ms` }} />}
  </div>
}
