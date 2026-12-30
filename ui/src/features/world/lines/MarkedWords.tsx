import { useMemo, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { WordDecorationContext, type WordDecoration } from '../../../components/reading/word-decoration'
import type { GymOutcome, GymWord } from '../../../generated/contracts'

/** What can stand on the words of a line in a game. */
export interface Marks {
  /** It is not there to read for now. */
  covered?: (word: number) => boolean
  /** Somebody wants to read it all the same. */
  onUncover?: (word: number) => void
  /** What that does, or costs. */
  uncovers?: string
  /** What became of each word, as far as that is known. */
  outcomes?: readonly GymOutcome[]
}

const WORSE: Record<GymOutcome, number> = { came: 0, nearly: 1, missed: 2 }

/** Marks words of a line, whatever draws it: they stay the app's own words, with everything that can be done with them. Where one
 * note is about several words, they are one piece here as well. */
export function MarkedWords({ line: { text, words }, covered, onUncover, uncovers, outcomes, children }: Marks & { line: { text: string; words: readonly GymWord[] }; children: ReactNode }) {
  const tr = useI18n()
  const decoration = useMemo((): WordDecoration => ({
    text,
    word: (drawn, start, end) => {
      const here = words.flatMap((word, nth) => word.start < end && word.end > start ? [nth] : []), hidden = here.filter(nth => covered?.(nth))
      if (hidden.length > 0) return <button type="button" className="line-word" data-covered="" aria-label={tr('Show word {number}', { number: hidden[0] + 1 })} title={uncovers} disabled={!onUncover}
        onClick={event => { event.stopPropagation(); hidden.forEach(nth => onUncover?.(nth)) }}><span data-speech-source aria-hidden="true">{text.slice(start, end)}</span></button>
      const came = here.flatMap(nth => outcomes?.[nth] ?? []).sort((one, other) => WORSE[other] - WORSE[one])[0]
      return came ? <span className="line-word" data-outcome={came}>{drawn}</span> : drawn
    },
  }), [text, words, covered, onUncover, uncovers, outcomes, tr])
  return <WordDecorationContext value={decoration}>{children}</WordDecorationContext>
}
