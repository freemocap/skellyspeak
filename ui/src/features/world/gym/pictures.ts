import { soundTiming, type WordMatch } from '../../../domain/audio/word-alignment'
import type { AudioInspection, GymOutcome, GymWord, InspectionWordTiming } from '../../../generated/contracts'

/** What stands over the picture of a line that somebody has said, and what became of it there. The words of a picture are those
 * of whoever measured the sound, and the words of a line are what is lifted: neither knows of the other but by the text. */

interface Line { text: string; words: readonly GymWord[] }

/** Which of the line's words each word of the picture belongs to, or none. */
function belongs({ text, words }: Line, timing: InspectionWordTiming): (number | null)[] {
  let from = 0
  return timing.words.map(({ word }) => {
    const at = text.indexOf(word, from)
    if (at < 0) return null
    from = at + word.length
    const part = words.findIndex(({ start, end }) => at < end && from > start)
    return part < 0 ? null : part
  })
}

/** What became of each word of the picture, from what became of the words of the line. */
export const marksOf = (line: Line, timing: InspectionWordTiming, outcomes: readonly GymOutcome[]): WordMatch[] =>
  belongs(line, timing).map(part => {
    const outcome = part === null ? undefined : outcomes[part]
    return outcome === 'came' ? 'same' : outcome === 'missed' ? 'missing' : 'unknown'
  })

/** The same picture without the words that are not to be read. Where they are said can still be seen. */
export function withoutWords(line: Line, timing: InspectionWordTiming, covered: (word: number) => boolean): InspectionWordTiming {
  const parts = belongs(line, timing)
  return { ...timing, words: timing.words.map((word, nth) => { const part = parts[nth]; return part !== null && covered(part) ? { ...word, word: '•••' } : word }) }
}

/** A recording whose words can be used, whatever the service said of some of them. */
export const sound = (seen: AudioInspection): AudioInspection => ({ ...seen, wordTiming: soundTiming(seen.wordTiming, seen.duration) })

/** Several recordings one after the other, seen as one. */
export function inOneGo(parts: readonly AudioInspection[]): AudioInspection {
  const [first] = parts
  if (!first) throw new Error('There is nothing to put together.')
  const from = parts.map((_, nth) => parts.slice(0, nth).reduce((sum, { duration }) => sum + duration, 0))
  const each = <T,>(take: (part: AudioInspection, at: number) => readonly T[]): T[] => parts.flatMap((part, nth) => take(part, from[nth]))
  return {
    ...first,
    duration: parts.reduce((sum, { duration }) => sum + duration, 0),
    waveform: { ...first.waveform, min: each(({ waveform }) => waveform.min), max: each(({ waveform }) => waveform.max) },
    spectrogram: {
      ...first.spectrogram, dbMin: Math.min(...parts.map(({ spectrogram }) => spectrogram.dbMin)), dbMax: Math.max(...parts.map(({ spectrogram }) => spectrogram.dbMax)),
      frameStartSeconds: each(({ spectrogram }, at) => spectrogram.frameStartSeconds.map(start => start + at)), bins: each(({ spectrogram }) => spectrogram.bins),
    },
    activity: {
      ...first.activity,
      regions: each(({ activity }, at) => activity.regions.map(({ start, end }) => ({ start: start + at, end: end + at }))),
      pauses: each(({ activity }, at) => activity.pauses.map(({ start, duration }) => ({ start: start + at, duration }))),
    },
    wordTiming: {
      status: parts.some(({ wordTiming }) => wordTiming.status === 'available') ? 'available' : 'unavailable', reason: first.wordTiming.reason, unsupported: [],
      words: each(({ wordTiming }, at) => wordTiming.words.map(word => ({ ...word, start: word.start + at, end: word.end + at, providerStart: word.providerStart + at, providerEnd: word.providerEnd + at }))).map((word, index) => ({ ...word, index })),
    },
  }
}
