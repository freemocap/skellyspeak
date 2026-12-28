import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { aloud, hasGap, toWrite } from '../../../../domain/world/phrasebook'
import type { LineAbout, Saying, TakeLine } from '../../../../domain/conversation/answer-ways'
import { unreportedInput, type InputEvidence } from '../../../../domain/learning/evidence/skills'
import type { AnswerWay } from '../../../../generated/contracts'
import { useMicrophonePresence } from '../../../../platform/audio/useMicrophonePresence'
import type { LanguageInfo } from '../../../../platform/ipc/tauri'
import { useAnswerWaysStore, useWaysHere } from '../../../../state/settings/answer-ways'

/** How long somebody looks puzzled. */
const PUZZLED_MS = 1600

/** A line that somebody else wrote, put in front of the learner to be read aloud. */
export interface Offered { text: string; whole: boolean; about?: LineAbout }

/** How the learner answers here, and what becomes of a line that is offered to them: whoever talks reads it
 * aloud, whoever writes writes on with it, and whoever picks or builds has said it with the press. */
export function useAnswering({ language, device, recording, editing, evidence, onInput, field, about, onTakeReady, submit }: {
  language: LanguageInfo | null
  /** The saved microphone, null for the system's own and undefined while that is not known. */
  device: string | null | undefined
  recording: boolean
  /** An earlier message is being put right. That is done in words, aloud or written. */
  editing: boolean
  evidence: RefObject<InputEvidence>
  onInput: (change: (before: string) => string) => void
  /** Where the message is written, once it is on the page. */
  field: () => HTMLTextAreaElement | null
  /** Tells apart what is answered. Whatever was put in front of the learner belongs to what was said last. */
  about: string
  /** Hands out what takes a line that is offered outside the answer. */
  onTakeReady?: (take: TakeLine | null) => void
  submit: (text: string, evidence: InputEvidence) => void
}) {
  const presence = useMicrophonePresence(device, recording)
  const nothing = device === null && presence?.state === 'missing' && presence.label === null && presence.detail === null
  const hears = language?.support.hears
  const saying: Saying = hears === 'no' || (language && language.transcriptionLanguage === null) ? 'not-heard' : nothing ? 'no-microphone' : hears === 'poorly' ? 'misheard' : 'heard'
  const here = useWaysHere(saying)
  const choose = useAnswerWaysStore(state => state.choose)
  const way: AnswerWay = editing && here.way !== 'said' ? 'typed' : here.way
  const [offered, setOffered] = useState<Offered | null>(null)
  /** What stands in the message without a word of the learner's own. */
  const ready = useRef<string | null>(null)
  const [puzzled, setPuzzled] = useState(0)
  /** Puts something into the message being written, after what stands there. */
  const write = (text: string) => {
    onInput(before => before.trim() ? `${before.trimEnd()} ${text}` : text)
    requestAnimationFrame(() => {
      const open = field(), gap = open?.value.lastIndexOf('…') ?? -1
      open?.focus()
      // Writing goes on where something is missing.
      if (gap >= 0) open!.setSelectionRange(gap, gap + 1)
    })
  }
  const latest = useRef({ way, offered, write, submit })
  latest.current = { way, offered, write, submit }
  const clear = useCallback(() => { ready.current = null; setOffered(null) }, [])
  useEffect(() => clear(), [clear, about])
  useEffect(() => {
    if (!puzzled) return
    const timer = setTimeout(() => setPuzzled(0), PUZZLED_MS)
    return () => clearTimeout(timer)
  }, [puzzled])

  const put = useCallback((text: string, whole: boolean, atOnce: boolean, known?: LineAbout) => {
    const { way, write, submit } = latest.current
    if (way === 'said') { setOffered({ text, whole, ...(known ? { about: known } : {}) }); return }
    if (way !== 'typed') {
      if (whole && atOnce) { submit(text, { ...unreportedInput(), suggestion: true, way: 'picked' }); return }
      choose('typed')
    }
    evidence.current = { ...evidence.current, [whole ? 'suggestion' : 'scaffold']: true }
    ready.current = whole ? text : null
    write(toWrite(text))
  }, [choose, evidence])

  /** A line of the village, which is said by being pressed where that is how somebody answers. */
  const take: TakeLine = useCallback((text, whole, known) => put(text, whole, true, known), [put])
  useEffect(() => { onTakeReady?.(take); return () => onTakeReady?.(null) }, [onTakeReady, take])

  return {
    way, here, saying, offered, take, clear,
    /** Somebody was held out a line that answers nothing. */
    puzzled: puzzled > 0,
    puzzle: () => setPuzzled(count => count + 1),
    choose: useCallback((next: AnswerWay) => { setOffered(null); choose(next) }, [choose]),
    /** A line the coach suggests, to look at first. */
    use: useCallback((text: string, source: 'suggestion' | 'scaffold') => put(text, source === 'suggestion', false), [put]),
    /** The line in front of the learner, sent without being said. */
    sendUnsaid: () => { if (offered?.whole) { setOffered(null); submit(offered.text, { ...unreportedInput(), suggestion: true, way: 'picked' }) } },
    /** One of the lines to pick from, after so many that answered nothing. */
    pick: (text: string, missed: number) => hasGap(text) ? put(text, false, true) : submit(text, { ...unreportedInput(), suggestion: true, way: 'picked', missed }),
    build: (text: string) => submit(text, { ...unreportedInput(), scaffold: true, way: 'built' }),
    /** How the message that is about to be sent was made. */
    made: (text: string): InputEvidence => {
      const known = evidence.current, { offered } = latest.current
      if (known.modality !== 'speech_transcript') return { ...known, way: ready.current === text ? 'picked' : 'typed' }
      return { ...known, way: 'said', suggestion: known.suggestion || offered?.whole === true, scaffold: known.scaffold || offered?.whole === false }
    },
  }
}
export type Answering = ReturnType<typeof useAnswering>

/** A line as it is read out, without the mark for the word that is missing. */
export const readOut = ({ text, whole }: Offered): string => whole ? text : aloud(text)
