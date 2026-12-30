import type { InspectionWordTiming } from '../../generated/contracts'

export type WordMatch = 'same' | 'missing' | 'unknown'
/** Whether a word of the take is the one of the reference that it is held against. */
export type SameWord = (reference: string, take: string) => boolean

const key = (word: string) => word.normalize('NFC').toLowerCase().replace(/[\p{P}\p{White_Space}]/gu, '')
/** Canonical equivalence, case and punctuation. Marks remain significant. */
const exactly: SameWord = (reference, take) => key(reference) !== '' && key(reference) === key(take)

/** How far apart two words are, in signs that a reader would count. */
function distance(one: readonly string[], other: readonly string[]): number {
  let before = Array.from({ length: other.length + 1 }, (_, at) => at)
  for (const [row, sign] of one.entries()) {
    const now = [row + 1]
    other.forEach((against, column) => { now.push(Math.min(before[column] + (sign === against ? 0 : 1), before[column + 1] + 1, now[column] + 1)) })
    before = now
  }
  return before[other.length]
}

/** So much of the longer one of two words has to be the same for them to stand under each other. */
const ALIKE = 0.6
/** Goes by the letters alone, as the score does, and lets a word pass that was written down a little differently. It is only
 * for where words stand in a picture, and says nothing about how they sounded. */
export const alike: SameWord = (reference, take) => {
  const [one, other] = [reference, take].map(word => [...key(word).normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC')])
  const longest = Math.max(one.length, other.length)
  return Math.min(one.length, other.length) > 0 && 1 - distance(one, other) / longest >= ALIKE
}

/** The words of a recording that stand where they can have been said: one after the other, within it, and for some time. A
 * word that does not is left out, and takes nothing away from the others. */
export function soundTiming(timing: InspectionWordTiming, duration: number): InspectionWordTiming {
  let last = 0
  const words = timing.words.flatMap(word => {
    const [start, end] = [Math.max(word.start, last), Math.min(word.end, duration)]
    if (word.word.trim().length === 0 || !(end - start > 0.01)) return []
    last = end
    return [{ ...word, start, end, clipped: false }]
  })
  return { ...timing, status: words.length > 0 ? 'available' : 'unavailable', words, unsupported: [] }
}

/** Display-only correspondence, by default of words that are the same but for case and punctuation. Original labels and
 * playback times are untouched. */
export function matchTimedWords(reference: InspectionWordTiming, take: InspectionWordTiming,
  referenceDuration: number, takeDuration: number, same: SameWord = exactly) {
  const valid = (timing: InspectionWordTiming, duration: number) => {
    let end = 0
    return Number.isFinite(duration) && duration > 0 && timing.status === 'available'
      && !timing.unsupported.length && timing.words.length > 0 && timing.words.every((word, nth) => {
        // The last word often ends a little after the recording in what the service says, and is cut off there. Words are
        // lined up by where they begin, and that is known.
        const okay = (!word.clipped || nth === timing.words.length - 1) && word.word.trim().length > 0 && Number.isFinite(word.start)
          && Number.isFinite(word.end) && word.start >= end && word.end > word.start && word.end <= duration
        end = word.end
        return okay
      })
  }
  if (!valid(reference, referenceDuration) || !valid(take, takeDuration)) return null
  const a = reference.words.map(word => word.word), b = take.words.map(word => word.word)
  const equal = a.map(one => b.map(other => same(one, other)))
  // Ordered correspondence handles repeated words without crossing time anchors.
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    lengths[i][j] = equal[i][j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1])
  const pairs: { reference: number; take: number }[] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (equal[i][j]) { pairs.push({ reference: i++, take: j++ }) }
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++
    else j++
  }
  return {
    pairs,
    reference: a.map((_, index): WordMatch => pairs.some(pair => pair.reference === index) ? 'same' : 'missing'),
    take: b.map((_, index): WordMatch => pairs.some(pair => pair.take === index) ? 'same' : 'unknown'),
  }
}

/** Piecewise linear display warp through matched starts. Missing words never
 * create timestamps; playback continues to use the original recording. */
export function wordAlignment(reference: InspectionWordTiming, take: InspectionWordTiming,
  referenceDuration: number, takeDuration: number, same: SameWord = exactly): ((seconds: number) => number) | null {
  const matches = matchTimedWords(reference, take, referenceDuration, takeDuration, same)
  if (!matches?.pairs.length) return null
  const points = matches.pairs.map(pair => ({ from: take.words[pair.take].start, to: reference.words[pair.reference].start }))
  if (points[0].from > 0) points.unshift({ from: 0, to: 0 })
  points.push({ from: takeDuration, to: referenceDuration })
  return seconds => {
    const time = Math.max(0, Math.min(takeDuration, seconds))
    const index = points.findIndex(point => point.from >= time)
    if (index === 0) return points[0].to
    const left = points[index - 1], right = points[index]
    return left.to + (time - left.from) / (right.from - left.from) * (right.to - left.to)
  }
}
