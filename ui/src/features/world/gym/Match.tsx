import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { TakeMeasures } from '../../../components/learning/TakeMeasures'
import { useI18n } from '../../../components/localization/i18n'
import { RecordingTrack } from '../../../components/media/RecordingTrack'
import { sharedScale } from '../../../components/media/Spectrogram'
import { useAnimatedAlignment } from '../../../components/media/useAnimatedAlignment'
import { useClipArrival } from '../../../components/media/useClipArrival'
import type { ClipPreview } from '../../../components/media/useClipPreview'
import { alike, matchTimedWords, wordAlignment, type WordMatch } from '../../../domain/audio/word-alignment'
import type { AudioInspection, GymOutcome, GymWord } from '../../../generated/contracts'
import { marksOf, withoutWords } from './pictures'
import { useCrowded } from './useCrowded'
import type { Side, Stretch, useDuet } from './useDuet'

/** So long the picture of a take needs to bend until its words stand under those of the target. */
const BENDS_MS = 750
/** A word is heard with a little of what is around it. */
const [BEFORE, AFTER] = [0.05, 0.08]

/** The picture of a line as somebody says it, and under it how the learner has said it, with the same words under each other. A
 * press on a word plays it out of both, and either of them can be dragged through. */
export function Match({ line, target, targetNote, alone = false, take, recordingId, clip, outcomes, covered, direction, duet, enabled, names, hint, measures }: {
  line: { text: string; words: readonly GymWord[] }
  target: AudioInspection | null
  /** What stands there as long as there is no target. */
  targetNote: ReactNode
  /** There is nothing to hold it against. */
  alone?: boolean
  take: AudioInspection | null
  recordingId: string | undefined
  /** What was just said, before anybody has understood it. */
  clip: ClipPreview | null
  /** What became of the words of the line, as far as that is known. */
  outcomes: readonly GymOutcome[]
  /** Words that are not to be read yet. */
  covered: (word: number) => boolean
  direction: 'ltr' | 'rtl'
  duet: ReturnType<typeof useDuet>
  /** Nothing can be played while the microphone is on. */
  enabled: boolean
  names: { target: string; take: string }
  /** What stands there as long as nothing has been said. */
  hint: ReactNode
  /** How long both of them are, and how fast, beside the pictures where there is room. */
  measures?: boolean
}) {
  const tr = useI18n()
  const [lined, setLined] = useState(true)
  const picture = take?.spectrogram ?? clip?.spectrum.data ?? null, own = take?.duration ?? clip?.spectrum.endSeconds ?? 1
  const matches = useMemo(() => target && take && matchTimedWords(target.wordTiming, take.wordTiming, target.duration, take.duration, alike), [target, take])
  const bend = useMemo(() => target && take && lined ? wordAlignment(target.wordTiming, take.wordTiming, target.duration, take.duration, alike) : null, [target, take, lined])
  const map = useAnimatedAlignment(bend, own, target?.duration ?? 1, clip?.recordingId ?? recordingId, BENDS_MS)
  const arrival = useClipArrival(clip?.recordingId)
  const spectra = [target?.spectrogram, picture].filter(entry => entry != null)
  const scale = spectra.length > 0 ? sharedScale(spectra) : undefined
  // Side by side as they were said, the longer one takes all of the width.
  const longest = Math.max(target?.duration ?? 0, picture ? own : 0, 0.001), as = (seconds: number) => ({ width: `${lined || !picture || !target ? 100 : seconds / longest * 100}%` })

  const marks = useMemo(() => target && outcomes.length > 0 ? marksOf(line, target.wordTiming, outcomes) : undefined, [line, target, outcomes])
  const known = alone && take && outcomes.length > 0 ? marksOf(line, take.wordTiming, outcomes) : matches && marks ? matches.take.map((_, nth): WordMatch => { const pair = matches.pairs.find(one => one.take === nth); return pair ? marks[pair.reference] ?? 'unknown' : 'unknown' }) : undefined
  const shown = useMemo(() => target && withoutWords(line, target.wordTiming, covered), [line, target, covered])

  /** Where each word stands in the end, as a part of the width there is. */
  const places = useMemo(() => {
    const above = target?.wordTiming.words.map(({ start }) => start / (lined ? target.duration : longest)) ?? []
    const under = take?.wordTiming.words.map(({ start }) => bend && target ? bend(start) / target.duration : start / (lined ? own : longest)) ?? []
    return alone ? [under] : [above, under]
  }, [target, take, bend, lined, longest, own, alone])
  const host = useRef<HTMLDivElement>(null), crowded = useCrowded(host, places)

  /** One word out of both, first the one that was pressed. */
  const word = (side: Side, start: number) => {
    const seen = { target, take }, nth = seen[side]?.wordTiming.words.findIndex(entry => entry.start === start) ?? -1
    if (nth < 0) return
    const pair = matches?.pairs.find(one => (side === 'target' ? one.reference : one.take) === nth)
    const part = (of: Side, at: number | undefined): Stretch[] => { const found = at === undefined ? undefined : seen[of]?.wordTiming.words[at]; return found ? [{ side: of, from: Math.max(0, found.start - BEFORE), to: found.end + AFTER }] : [] }
    const other = side === 'target' ? 'take' : 'target'
    void duet.play([...part(side, nth), ...part(other, side === 'target' ? pair?.take : pair?.reference)])
  }
  const key = (side: Side, there: boolean) => <button type="button" className="world-button gym-side" disabled={!there || !enabled} aria-pressed={duet.playing === side}
    aria-label={tr(duet.playing === side ? 'Stop {who}' : 'Play {who}', { who: names[side] })} onClick={() => duet.toggle(side)}>
    <ToolbarIcon name={duet.playing === side ? 'stop' : 'play'} size={16} /><small dir="auto">{names[side]}</small>
  </button>

  return <div ref={host} className="gym-match" data-alone={alone ? '' : undefined} data-crowded={crowded ? '' : undefined} data-time={direction} data-measures={measures && take ? '' : undefined}>
    {!alone && <>{key('target', target !== null)}
    <div className="gym-track" dir="ltr">{target && scale
      ? <RecordingTrack spectrogram={target.spectrogram} duration={target.duration} sourceDuration={target.duration} scale={scale} mapTime={undefined} words={shown} text={line.text} outcomes={marks} time={duet.times.target} direction={direction} label={names.target}
          onSeek={enabled ? seconds => duet.at('target', seconds) : undefined} onWordSeek={enabled ? start => word('target', start) : undefined} scrub={enabled ? duet.scrubs.target : undefined} style={as(target.duration)} plotRef={undefined} attempt={false} />
      : <div className="gym-track-empty">{targetNote}</div>}</div></>}
    <span className="gym-sides">{key('take', take !== null)}
      {bend !== null || !lined ? <button type="button" className="world-button icon gym-line-up" aria-pressed={lined} aria-label={tr('Line up the words')} title={tr('Line up the words')} onClick={() => setLined(!lined)}><ToolbarIcon name="align" size={16} /></button> : null}
    </span>
    <div className="gym-track" dir="ltr">{picture && scale
      ? <RecordingTrack spectrogram={picture} duration={bend && target ? target.duration : own} sourceDuration={own} scale={scale} mapTime={map} words={take?.wordTiming ?? null} text={line.text} outcomes={known} time={duet.times.take} direction={direction} label={names.take}
          onSeek={enabled && take ? seconds => duet.at('take', seconds) : undefined} onWordSeek={enabled && take ? start => word('take', start) : undefined} scrub={enabled && take ? duet.scrubs.take : undefined} style={as(own)} plotRef={arrival} attempt />
      : <div className="gym-track-empty">{hint}</div>}</div>
    {measures && take && <TakeMeasures take={take} reference={target} words={line.words.length} />}
  </div>
}
