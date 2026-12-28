import { useContext, useMemo, type ReactNode } from 'react'
import type { LineAbout } from '../../domain/conversation/answer-ways'
import { aloud } from '../../domain/world/phrasebook'
import { LookingUpContext } from './looking-up'
import { ReadingPreferencesContext } from './ReadingPreferences'
import { TargetMessage } from './TargetMessage'
import { useReadAloud } from './useReadAloud'

/** A line for the learner to say, as the message it would be: in its smallest form, as wide as its place, with everything
 * that can be done with a message in one thin row under it. What stands with it is up to the switches for all such lines.
 * What is not known of it is only asked for when one of its own tools is pressed. */
export function MessageToSay({ text, about, shown, rtl = false, silent = false, status = null, children }: {
  text: string
  about?: LineAbout
  shown: { meanings: boolean; sounds: boolean }
  rtl?: boolean
  /** The microphone is open, and would hear it too. */
  silent?: boolean
  /** What else there is to know about it. */
  status?: ReactNode
  /** What becomes of it: the keys at the other end of its tools. */
  children: ReactNode
}) {
  const voice = useReadAloud(aloud(text))
  // Only the switches decide what stands with it, whatever the settings have messages show.
  const preferences = useContext(ReadingPreferencesContext)
  const own = useMemo(() => ({ ...preferences, autoTranslate: false, alwaysRomanize: false, alwaysPronunciation: false }), [preferences])
  const meaning = about?.meaning || null, romanized = about?.romanized || null
  // What is looked up in here says nothing about how hard the partner's message was, even where both have the same words.
  return <div className="message-to-say"><LookingUpContext value={null}><ReadingPreferencesContext value={own}>
    {/* Nobody has said it yet, so there is no message to analyze or to keep for Practice. Both are there once it is one. */}
    <TargetMessage layout="compact" side="me" text={text} segments={[]} segmentsKey={text} translation={meaning} romanization={romanized} pronunciation={null}
      bulkReading={{ translations: meaning === null ? null : shown.meanings, phonetics: romanized === null ? null : shown.sounds }}
      lookupWords segmentsPending={false} translateLabel={null} analysis={false} addToDrill={false} provenance={null}
      speech={voice && { speaking: voice.playing, disabled: silent, onToggle: voice.onToggle, error: null }}
      annotation={null} status={status} additionalActions={children} focused={false} rtl={rtl} />
  </ReadingPreferencesContext></LookingUpContext></div>
}
