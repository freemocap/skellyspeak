import type { Drum, Instrument } from './instruments'

/** A piece of music as it is written down. A bar is a line of notes, each with its length
 * in steps: `B4:2 D5:1 r:3`, where `r` rests. */
export interface Tune {
  /** Steps in a bar, and how many of them go by in a minute. */
  steps: number
  pace: number
  /** Notes that this music tunes differently, in cents by their name without the octave.
   * `E~` is a note of its own; many scales have one between E flat and E. */
  tuning?: Readonly<Record<string, number>>
  melody: readonly string[]
  /** One for each bar: the lowest note, then what sounds above it. */
  chords: readonly (readonly string[])[]
  /** When which part of the chord is played: [step, which note, how loud]. */
  picking: readonly (readonly [number, number, number])[]
  /** One letter for each step: D the deep stroke, T the sharp one, s a shaker, c a clap. */
  drums: string
  lead: Instrument
  /** Takes the melody over the second time. */
  answer: Instrument
  backing: Instrument
  /** Doubles the melody below, in thirds of this scale. */
  thirds?: readonly string[]
  /** Turned up or down as a whole, to sound as loud as the other tunes do. */
  loud?: number
}

export interface Note { at: number; long: number; pitch: number }

const STEPS_UP: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, 'E~': 4, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, 'B~': 11, B: 11 }

/** The pitch of a written note in semitones as MIDI counts them, with the tune's own tuning. */
export function pitchOf(note: string, tuning: Tune['tuning'] = {}): number {
  const [, name, octave] = /^([A-G](?:#|b|~)?)(\d)$/.exec(note) ?? []
  if (name === undefined || STEPS_UP[name] === undefined) throw new Error(`Not a note: ${note}`)
  return (Number(octave) + 1) * 12 + STEPS_UP[name] + (tuning[name] ?? 0) / 100
}

/** The notes of one bar, in steps from its start. */
export function notesOf(bar: string, tuning?: Tune['tuning']): Note[] {
  let at = 0
  return bar.split(' ').filter(Boolean).flatMap(written => {
    const [note, length] = written.split(':')
    const long = Number(length)
    if (!Number.isFinite(long) || long <= 0) throw new Error(`How long is ${written}?`)
    const start = at
    at += long
    return note === 'r' ? [] : [{ at: start, long, pitch: pitchOf(note, tuning) }]
  })
}

export const lengthOf = (bar: string): number => bar.split(' ').filter(Boolean).reduce((sum, written) => sum + Number(written.split(':')[1]), 0)

/** The note two steps down the scale, for a second voice under the melody. */
export function thirdBelow(pitch: number, scale: readonly string[]): number {
  const names = scale.map(name => STEPS_UP[name])
  const steps = names.flatMap(up => [up - 24, up - 12, up, up + 12]).sort((a, b) => a - b)
  const within = pitch % 12
  const here = steps.findIndex(up => Math.abs(up - within) < 0.6)
  return here < 2 ? pitch - 12 : pitch - within + steps[here - 2]
}

const DRUM_OF: Record<string, Drum> = { D: 'dum', T: 'tek', s: 'shake', c: 'clap' }
export const strokesOf = (drums: string): { at: number; drum: Drum }[] =>
  [...drums].flatMap((letter, at) => DRUM_OF[letter] ? [{ at, drum: DRUM_OF[letter] }] : [])

/** How a tune is told: the melody first, so that a place can be told by its music right away, then everybody, then a
 * few bars of only its chords, the melody once more, and then it leaves the village to itself for a while. */
export const PASSES = ['melody', 'everybody', 'chords', 'melody', 'rest'] as const
export type Pass = (typeof PASSES)[number]
