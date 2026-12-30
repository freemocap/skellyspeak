import { useEffect, useRef } from 'react'
import { sharedScale, Spectrogram } from '../../../components/media/Spectrogram'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import { useI18n } from '../../../components/localization/i18n'
import type { AudioInspection, GymLineView, GymOutcome, InspectionSpectrogram } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { LineRow } from '../lines/Line'
import type { AboutOf } from '../lines/useAbout'
import { bandOf, SmallScore } from './Score'

/** One thing that was said, over the voice to come near to. */
export interface Belted {
  line: GymLineView
  /** How somebody says it who can. */
  target: AudioInspection | null
  /** How the learner has said it. */
  own: { spectrogram: InspectionSpectrogram; seconds: number } | null
  /** How much of it came across, or null as long as that is not known. */
  score: number | null
  outcomes: readonly GymOutcome[]
  /** Nothing more will come of it. */
  over: boolean
}

/** A picture is as wide as this part of what a large one is. */
const SMALL = 0.18
/** What a word means and how it is read stands in its card. Where many of them are side by side there is no room for that. */
export const WORDS = { meanings: false, sounds: false }

/** Everything that was said, one thing beside the other: the voice to come near to above, one's own under it, both as wide as the
 * other, and what came of it. The newest one is always in sight. */
export function Belt({ words, language, about, voice, open = null, onOpen }: {
  words: readonly Belted[]
  language: LanguageInfo
  about: AboutOf
  /** Who says them, once nobody is recorded any more. */
  voice?: (line: GymLineView) => MessagePlay
  /** The one that is looked at more closely. */
  open?: number | null
  onOpen?: (place: number) => void
}) {
  const tr = useI18n()
  const list = useRef<HTMLOListElement>(null), many = words.length
  useEffect(() => { if (!onOpen) list.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest', inline: 'end' }) }, [many, onOpen])
  return <ol ref={list} className="gym-belt" aria-label={tr('What you said')} data-looks={onOpen ? '' : undefined}>{words.map(({ line, target, own, score, outcomes, over }, place) => {
    const spectra = [target?.spectrogram, own?.spectrogram].filter(entry => entry != null), scale = spectra.length > 0 ? sharedScale(spectra) : undefined
    const pictures = <>
      <span className="gym-belt-plot">{target && <Spectrogram data={target.spectrogram} duration={target.duration} zoom={SMALL} scale={scale} />}</span>
      <span className="gym-belt-plot" data-own="">{own && <Spectrogram data={own.spectrogram} duration={own.seconds} zoom={SMALL} scale={scale} />}</span>
    </>
    return <li key={place} data-band={score === null ? undefined : bandOf(score)}>
      {onOpen && own ? <button type="button" className="gym-belt-pictures" aria-pressed={open === place} aria-label={tr('See it once more')} title={tr('See it once more')} onClick={() => onOpen(place)}>{pictures}</button> : <span className="gym-belt-pictures">{pictures}</span>}
      <span className="gym-belt-text"><LineRow line={line} about={about(line)} shown={WORDS} language={language} voice={voice?.(line) ?? null} outcomes={outcomes} />{score !== null || over ? <SmallScore score={score} /> : null}</span>
    </li>
  })}</ol>
}
