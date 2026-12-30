import { useContext, useMemo, type ReactNode } from 'react'
import type { LineAbout, Shown } from '../../domain/conversation/answer-ways'
import { aloud } from '../../domain/world/phrasebook'
import type { GlossSegment } from '../../generated/contracts'
import { LookingUpContext, type LookingUp } from './looking-up'
import type { MessagePlay } from './MessageTools'
import { ReadingPreferencesContext } from './ReadingPreferences'
import { TargetMessage } from './TargetMessage'
import { useReadAloud } from './useReadAloud'

const NONE: GlossSegment[] = []

/** A line for the learner to say, as the message it would be: in its smallest form, as wide as its place, with everything
 * that can be done with a message in one thin row under it. What stands with it is up to the switches for all such lines.
 * What is not known of it is only asked for when one of its own tools is pressed. */
export function MessageToSay({ text, by = 'me', about, segments = NONE, voice: own, lookingUp = null, shown, rtl = false, silent = false, explains = false, status = null, children }: {
  text: string
  /** Whose words they are. */
  by?: 'me' | 'bot'
  about?: LineAbout
  /** What is known of its words already. */
  segments?: GlossSegment[]
  /** Who says it, where that is not the voice for reading aloud. None where it cannot be heard. */
  voice?: MessagePlay | null
  /** Whoever wants to know what is looked up in it. */
  lookingUp?: LookingUp | null
  shown: Shown
  rtl?: boolean
  /** Somebody has said it before, so it can be explained and kept for Practice like any message. */
  explains?: boolean
  /** The microphone is open, and would hear it too. */
  silent?: boolean
  /** What else there is to know about it. */
  status?: ReactNode
  /** What becomes of it: the keys at the other end of its tools. */
  children: ReactNode
}) {
  const read = useReadAloud(aloud(text)), voice = own === undefined ? read : own
  // Only the switches decide what stands with it, whatever the settings have messages show.
  const preferences = useContext(ReadingPreferencesContext)
  const mine = useMemo(() => ({ ...preferences, autoTranslate: false, alwaysRomanize: false, alwaysPronunciation: false }), [preferences])
  const meaning = about?.meaning || null, romanized = about?.romanized || null
  // What is looked up in here says nothing about how hard the partner's message was, even where both have the same words.
  return <div className="message-to-say"><LookingUpContext value={lookingUp}><ReadingPreferencesContext value={mine}>
    {/* What nobody has said yet is no message to analyze or to keep for Practice. Both are there once it is one. */}
    <TargetMessage layout="compact" side={by} text={text} segments={segments} segmentsKey={text} translation={meaning} romanization={romanized} pronunciation={null}
      bulkReading={{ translations: meaning === null ? null : shown.meanings, phonetics: romanized === null ? null : shown.sounds }}
      lookupWords segmentsPending={false} translateLabel={null} analysis={explains ? null : false} addToDrill={explains} provenance={null}
      readAloud={voice !== null} speech={voice && { speaking: voice.playing, preparing: voice.preparing, disabled: silent || voice.disabled, onToggle: voice.onToggle, error: null }}
      annotation={null} status={status} additionalActions={children} focused={false} rtl={rtl} />
  </ReadingPreferencesContext></LookingUpContext></div>
}
