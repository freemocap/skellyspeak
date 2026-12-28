import type { Tune } from '../../../platform/audio/world/tune'

/** More music for the villages, written for this app like the pieces in `tunes.ts`. None of it is a tune that
 * exists; what it borrows are the scales, the beats and the ways to play of music from there. */

const WALTZ: Tune['picking'] = [[0, 0, 1], [2, 1, 0.7], [2, 2, 0.7], [2, 3, 0.6], [4, 1, 0.6], [4, 2, 0.6], [4, 3, 0.5]]

/** Alpine Valley: a slow Ländler, with the second voice in thirds below. */
const ALPS: Tune = {
  steps: 6, pace: 252, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 0.92, thirds: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  melody: [
    'D5:2 B4:1 D5:1 G5:2', 'F#5:2 E5:1 D5:1 C5:2', 'A4:2 C5:1 E5:1 D5:2', 'B4:3 r:1 D5:2',
    'D5:2 B4:1 D5:1 G5:2', 'A5:2 G5:1 E5:1 C5:2', 'D5:1 E5:1 F#5:1 D5:1 C5:1 A4:1', 'G4:4 r:2',
    'B5:2 G5:1 B5:1 A5:2', 'A5:2 F#5:1 A5:1 G5:2', 'G5:2 E5:1 G5:1 E5:2', 'D5:4 r:2',
    'C5:1 D5:1 E5:1 F#5:1 G5:1 A5:1', 'B5:2 G5:2 D5:2', 'A4:1 B4:1 C5:1 E5:1 D5:1 F#4:1', 'G4:4 r:2',
  ],
  chords: [
    ['G2', 'D4', 'G4', 'B4'], ['D2', 'C4', 'F#4', 'A4'], ['D2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'],
    ['G2', 'D4', 'G4', 'B4'], ['C2', 'C4', 'E4', 'G4'], ['D2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'],
    ['G2', 'D4', 'G4', 'B4'], ['D2', 'C4', 'F#4', 'A4'], ['C2', 'C4', 'E4', 'G4'], ['G2', 'D4', 'G4', 'B4'],
    ['D2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'], ['D2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'],
  ],
  picking: WALTZ, drums: 'D.s.s.',
}

/** Provence: a dance hand in hand, six to the bar, for a small pipe and a long drum. */
const LAVENDER: Tune = {
  steps: 6, pace: 300, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.78,
  melody: [
    'D5:2 E5:1 F5:2 D5:1', 'E5:2 F5:1 E5:3', 'C5:2 D5:1 E5:2 C5:1', 'D5:2 C5:1 A4:3',
    'D5:2 E5:1 F5:2 G5:1', 'A5:2 G5:1 F5:2 E5:1', 'F5:2 D5:1 E5:2 C#5:1', 'D5:4 r:2',
    'A5:2 A5:1 A5:2 G5:1', 'F5:2 G5:1 A5:3', 'G5:2 G5:1 G5:2 F5:1', 'E5:2 F5:1 G5:3',
    'F5:2 E5:1 D5:2 E5:1', 'F5:2 D5:1 A4:3', 'Bb4:1 A4:1 G4:1 A4:1 B4:1 C#5:1', 'D5:4 r:2',
  ],
  chords: [
    ['D2', 'D4', 'F4', 'A4'], ['A2', 'C4', 'E4', 'A4'], ['C3', 'C4', 'E4', 'G4'], ['D2', 'D4', 'F4', 'A4'],
    ['D2', 'D4', 'F4', 'A4'], ['F2', 'C4', 'F4', 'A4'], ['A2', 'E4', 'A4', 'C#5'], ['D2', 'D4', 'F4', 'A4'],
    ['F2', 'C4', 'F4', 'A4'], ['D2', 'D4', 'F4', 'A4'], ['C3', 'C4', 'E4', 'G4'], ['C3', 'C4', 'E4', 'G4'],
    ['Bb2', 'D4', 'F4', 'Bb4'], ['D2', 'D4', 'F4', 'A4'], ['A2', 'E4', 'G4', 'C#5'], ['D2', 'D4', 'F4', 'A4'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.6], [2, 2, 0.6], [3, 0, 0.7], [5, 2, 0.6], [5, 3, 0.55]], drums: 'D.DD.s',
}

/** St. Lawrence Harbor: a reel for a kitchen full of people, with the feet of whoever sits tapping along. */
const KITCHEN: Tune = {
  steps: 8, pace: 350, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 0.84,
  melody: [
    'D5:1 F#5:1 A5:1 F#5:1 D5:1 F#5:1 A5:1 F#5:1', 'E5:1 F#5:1 G5:1 E5:1 C#5:1 E5:1 A4:1 C#5:1', 'D5:1 C#5:1 D5:1 E5:1 F#5:1 E5:1 D5:1 B4:1', 'A4:1 B4:1 C#5:1 A4:1 D5:2 r:2',
    'D5:1 F#5:1 A5:1 F#5:1 D5:1 F#5:1 A5:1 F#5:1', 'G5:1 F#5:1 E5:1 D5:1 C#5:1 D5:1 E5:1 C#5:1', 'D5:1 A4:1 B4:1 G4:1 F#4:1 A4:1 G4:1 E4:1', 'D4:2 D5:2 D5:2 r:2',
    'A5:2 F#5:1 A5:1 B5:1 A5:1 F#5:1 D5:1', 'G5:2 E5:1 G5:1 A5:1 G5:1 E5:1 C#5:1', 'F#5:1 G5:1 A5:1 F#5:1 D5:1 E5:1 F#5:1 D5:1', 'E5:1 D5:1 C#5:1 B4:1 A4:2 r:2',
    'A5:2 F#5:1 A5:1 B5:1 A5:1 F#5:1 D5:1', 'G5:1 B5:1 A5:1 G5:1 F#5:1 E5:1 D5:1 E5:1', 'F#5:1 A5:1 G5:1 E5:1 D5:1 E5:1 C#5:1 A4:1', 'D5:4 r:4',
  ],
  chords: [
    ['D2', 'D4', 'F#4', 'A4'], ['A2', 'E4', 'A4', 'C#5'], ['D2', 'D4', 'F#4', 'A4'], ['A2', 'E4', 'A4', 'C#5'],
    ['D2', 'D4', 'F#4', 'A4'], ['A2', 'E4', 'G4', 'C#5'], ['D2', 'D4', 'F#4', 'A4'], ['D2', 'D4', 'F#4', 'A4'],
    ['D2', 'D4', 'F#4', 'A4'], ['A2', 'E4', 'G4', 'C#5'], ['B2', 'D4', 'F#4', 'B4'], ['A2', 'E4', 'A4', 'C#5'],
    ['D2', 'D4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'], ['A2', 'E4', 'G4', 'C#5'], ['D2', 'D4', 'F#4', 'A4'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.6], [2, 2, 0.6], [4, 0, 0.8], [6, 2, 0.6], [6, 3, 0.55]], drums: 'DsTsDsTs',
}

/** Maple Harbor: a song for the porch, picked on a guitar. */
const PORCH: Tune = {
  steps: 8, pace: 214, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 1.12,
  melody: [
    'G4:3 A4:1 B4:2 D5:2', 'E5:3 D5:1 B4:4', 'G4:3 A4:1 B4:2 G4:2', 'A4:6 r:2',
    'G4:3 A4:1 B4:2 D5:2', 'E5:2 G5:2 E5:1 D5:3', 'B4:2 D5:1 B4:1 A4:2 G4:2', 'G4:6 r:2',
    'D5:3 E5:1 D5:2 B4:2', 'E5:3 G5:1 E5:2 D5:2', 'D5:3 B4:1 G4:2 B4:2', 'A4:6 r:2',
    'B4:3 D5:1 E5:2 D5:2', 'G5:3 E5:1 D5:4', 'B4:2 A4:2 G4:1 E4:3', 'G4:6 r:2',
  ],
  chords: [
    ['G2', 'B3', 'D4', 'G4'], ['C3', 'G3', 'E4', 'G4'], ['G2', 'B3', 'D4', 'G4'], ['D3', 'A3', 'D4', 'F#4'],
    ['G2', 'B3', 'D4', 'G4'], ['C3', 'G3', 'E4', 'G4'], ['E2', 'B3', 'E4', 'G4'], ['G2', 'B3', 'D4', 'G4'],
    ['G2', 'B3', 'D4', 'G4'], ['C3', 'G3', 'E4', 'G4'], ['G2', 'B3', 'D4', 'G4'], ['D3', 'A3', 'D4', 'F#4'],
    ['E2', 'B3', 'E4', 'G4'], ['C3', 'G3', 'E4', 'G4'], ['D3', 'A3', 'D4', 'F#4'], ['G2', 'B3', 'D4', 'G4'],
  ],
  picking: [[0, 0, 1], [1, 2, 0.5], [2, 1, 0.6], [3, 3, 0.55], [4, 0, 0.7], [5, 2, 0.5], [6, 1, 0.6], [7, 3, 0.5]], drums: 'D.s.T.s.',
}

/** Meadow Green: a jig for a pipe, a small drum and bells on somebody's knees. */
const MEADOW: Tune = {
  steps: 6, pace: 292, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.84,
  melody: [
    'G4:2 B4:1 D5:2 B4:1', 'C5:2 E5:1 D5:3', 'B4:2 C5:1 D5:1 C5:1 B4:1', 'A4:4 r:2',
    'G4:2 B4:1 D5:2 G5:1', 'F#5:2 E5:1 D5:2 C5:1', 'B4:1 C5:1 D5:1 A4:2 F#4:1', 'G4:4 r:2',
    'G5:2 F#5:1 G5:2 D5:1', 'E5:2 D5:1 E5:3', 'C5:2 B4:1 C5:2 E5:1', 'D5:4 r:2',
    'G5:2 D5:1 E5:2 C5:1', 'D5:2 B4:1 C5:2 A4:1', 'B4:1 D5:1 B4:1 A4:2 F#4:1', 'G4:4 r:2',
  ],
  chords: [
    ['G2', 'B3', 'D4', 'G4'], ['C3', 'G3', 'C4', 'E4'], ['G2', 'B3', 'D4', 'G4'], ['D3', 'A3', 'D4', 'F#4'],
    ['G2', 'B3', 'D4', 'G4'], ['D3', 'A3', 'D4', 'F#4'], ['D3', 'A3', 'D4', 'F#4'], ['G2', 'B3', 'D4', 'G4'],
    ['G2', 'B3', 'D4', 'G4'], ['C3', 'G3', 'C4', 'E4'], ['A2', 'A3', 'C4', 'E4'], ['D3', 'A3', 'D4', 'F#4'],
    ['C3', 'G3', 'C4', 'E4'], ['G2', 'B3', 'D4', 'G4'], ['D3', 'A3', 'D4', 'F#4'], ['G2', 'B3', 'D4', 'G4'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.55], [2, 2, 0.55], [3, 0, 0.65], [5, 2, 0.55], [5, 3, 0.5]], drums: 'DssTss',
}

/** Bahia Bay: a guitar that is always a little ahead of the beat. */
const BAY: Tune = {
  steps: 8, pace: 330, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 0.88,
  melody: [
    'E5:3 D5:3 C5:2', 'A4:3 B4:3 C5:2', 'D5:3 Bb4:3 G4:2', 'E4:3 G4:3 Bb4:2',
    'A4:3 C5:3 E5:2', 'D5:3 C5:1 A4:4', 'B4:3 D5:3 F5:2', 'E5:5 r:3',
    'G5:3 E5:3 C5:2', 'A5:3 G5:3 E5:2', 'F5:3 D5:3 Bb4:2', 'E5:1 D5:1 C5:2 Bb4:4',
    'A4:3 C5:3 F5:2', 'E5:3 D5:3 C5:2', 'B4:3 G4:3 B4:2', 'C5:5 r:3',
  ],
  chords: [
    ['A2', 'G3', 'C4', 'E4'], ['D2', 'F#3', 'A3', 'C4'], ['G2', 'F3', 'Bb3', 'D4'], ['C3', 'E3', 'G3', 'Bb3'],
    ['F2', 'A3', 'C4', 'E4'], ['D2', 'F3', 'A3', 'C4'], ['G2', 'F3', 'B3', 'D4'], ['C3', 'E3', 'G3', 'D4'],
    ['C3', 'E3', 'G3', 'D4'], ['A2', 'G3', 'C4', 'E4'], ['G2', 'F3', 'Bb3', 'D4'], ['C3', 'E3', 'G3', 'Bb3'],
    ['F2', 'A3', 'C4', 'E4'], ['D2', 'F3', 'A3', 'C4'], ['G2', 'F3', 'B3', 'D4'], ['C3', 'E3', 'G3', 'D4'],
  ],
  picking: [[0, 0, 1], [0, 1, 0.55], [0, 2, 0.55], [3, 1, 0.6], [3, 2, 0.6], [3, 3, 0.55], [4, 0, 0.8], [6, 1, 0.55], [6, 2, 0.55], [6, 3, 0.5]], drums: 'DssTDsTs',
}

/** Tea Terrace Town: five notes, plucked slowly, each chord swept upwards. */
const TERRACES: Tune = {
  steps: 8, pace: 172, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 1.4,
  melody: [
    'D5:2 E5:1 G5:1 E5:2 D5:2', 'B4:2 D5:1 B4:1 A4:4', 'G4:2 A4:1 B4:1 D5:2 E5:2', 'D5:6 r:2',
    'E5:2 G5:1 A5:1 G5:2 E5:2', 'D5:1 E5:1 D5:1 B4:1 A4:4', 'B4:2 A4:1 G4:1 E4:2 G4:2', 'A4:6 r:2',
    'A5:3 G5:1 E5:2 G5:2', 'D5:3 E5:1 B4:4', 'A4:1 B4:1 D5:2 E5:1 D5:1 B4:2', 'A4:6 r:2',
    'G4:2 B4:1 D5:1 E5:2 D5:2', 'G5:3 E5:1 D5:4', 'B4:1 D5:1 B4:1 A4:1 G4:2 E4:2', 'G4:6 r:2',
  ],
  chords: [
    ['G2', 'D4', 'G4', 'B4'], ['E2', 'B3', 'E4', 'G4'], ['G2', 'D4', 'G4', 'B4'], ['D3', 'A3', 'D4', 'A4'],
    ['E2', 'B3', 'E4', 'G4'], ['D3', 'A3', 'D4', 'A4'], ['E2', 'B3', 'E4', 'G4'], ['A2', 'E4', 'A4', 'D5'],
    ['A2', 'E4', 'A4', 'D5'], ['G2', 'D4', 'G4', 'B4'], ['D3', 'A3', 'D4', 'A4'], ['A2', 'E4', 'A4', 'D5'],
    ['G2', 'D4', 'G4', 'B4'], ['E2', 'B3', 'E4', 'G4'], ['D3', 'A3', 'D4', 'A4'], ['G2', 'D4', 'G4', 'B4'],
  ],
  picking: [[0, 0, 1], [1, 1, 0.5], [1.3, 2, 0.45], [1.6, 3, 0.5], [5, 1, 0.45], [5.3, 2, 0.4], [5.6, 3, 0.45]], drums: 'T...s...',
}

/** Sandstone Bazaar: a melody that never goes straight up or down its scale, over one held note. */
const BAZAAR: Tune = {
  steps: 8, pace: 276, lead: 'oud', answer: 'reed', backing: 'oud', loud: 1.1,
  melody: [
    'D5:2 C#5:1 B4:1 A4:2 B4:2', 'G4:2 A4:1 B4:1 A4:4', 'F#4:2 A4:1 G4:1 F#4:2 E4:2', 'D4:2 E4:1 G4:1 F#4:4',
    'A4:2 B4:1 D5:1 E5:2 D5:2', 'F#5:2 E5:1 D5:1 B4:2 D5:2', 'A4:1 B4:1 A4:1 G4:1 F#4:2 G4:2', 'A4:6 r:2',
    'D5:2 F#5:1 G5:1 A5:2 G5:2', 'F#5:2 E5:1 D5:1 E5:4', 'D5:2 B4:1 D5:1 A4:2 B4:2', 'G4:1 A4:1 B4:2 A4:4',
    'G4:2 B4:1 A4:1 G4:2 F#4:2', 'E4:2 G4:1 F#4:1 E4:2 D4:2', 'F#4:1 G4:1 A4:2 G4:1 F#4:1 E4:2', 'D4:6 r:2',
  ],
  chords: [['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3']],
  // Keherwa, in eight, under half of all songs there.
  picking: [[0, 0, 0.9], [1, 2, 0.5], [2, 1, 0.55], [4, 2, 0.5], [6, 1, 0.55], [7, 2, 0.45]], drums: 'DsTsTsDT',
}

/** Green Terrace Village: bronze keys that fit into each other's gaps, tuned as no piano is. */
const GONGS: Tune = {
  steps: 8, pace: 292, lead: 'bell', answer: 'marimba', backing: 'bell', loud: 0.62, tuning: { F: 36, B: -30 },
  melody: [
    'E5:1 F5:1 G5:1 F5:1 E5:1 F5:1 G5:2', 'B4:1 C5:1 E5:1 C5:1 B4:1 C5:1 E5:2', 'G5:1 F5:1 E5:1 F5:1 G5:1 B5:1 G5:2', 'E5:2 C5:2 B4:4',
    'C5:1 E5:1 C5:1 B4:1 C5:1 E5:1 F5:2', 'G5:1 F5:1 E5:1 C5:1 E5:1 F5:1 E5:2', 'B4:1 C5:1 B4:1 G4:1 B4:1 C5:1 E5:2', 'E5:6 r:2',
    'B5:1 G5:1 F5:1 G5:1 B5:1 G5:1 F5:2', 'G5:1 F5:1 E5:1 F5:1 G5:1 F5:1 E5:2', 'F5:1 E5:1 C5:1 E5:1 F5:1 E5:1 C5:2', 'B4:2 C5:2 E5:4',
    'G5:2 E5:1 F5:1 G5:2 B5:2', 'C6:1 B5:1 G5:1 B5:1 C6:1 B5:1 G5:2', 'F5:1 E5:1 C5:1 B4:1 C5:1 E5:1 F5:2', 'E5:6 r:2',
  ],
  chords: [
    ['E2', 'E4', 'B4'], ['E2', 'E4', 'B4'], ['G2', 'G4', 'B4'], ['E2', 'E4', 'B4'], ['C3', 'G4', 'C5'], ['G2', 'G4', 'B4'], ['E2', 'E4', 'B4'], ['E2', 'E4', 'B4'],
    ['E2', 'E4', 'B4'], ['G2', 'G4', 'B4'], ['C3', 'G4', 'C5'], ['E2', 'E4', 'B4'], ['G2', 'G4', 'B4'], ['C3', 'G4', 'C5'], ['C3', 'G4', 'C5'], ['E2', 'E4', 'B4'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.4], [4, 2, 0.45], [6, 1, 0.4]], drums: 'D.s.sDs.',
}

/** Birch River Town: a long song about a river, with the strings strumming under it. */
const RIVER: Tune = {
  steps: 8, pace: 218, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 1.1,
  melody: [
    'A4:2 B4:1 C5:1 D5:2 C5:2', 'B4:2 A4:2 E4:4', 'A4:2 C5:2 E5:2 D5:2', 'E5:6 r:2',
    'F5:3 E5:1 D5:2 F5:2', 'E5:3 D5:1 C5:2 E5:2', 'D5:2 C5:1 B4:1 A4:2 G#4:2', 'A4:6 r:2',
    'E5:2 E5:1 F5:1 G5:2 E5:2', 'F5:2 E5:1 D5:1 D5:4', 'D5:2 D5:1 E5:1 F5:2 D5:2', 'E5:2 D5:1 C5:1 C5:4',
    'A4:1 B4:1 C5:1 D5:1 E5:2 A5:2', 'G5:2 F5:1 E5:1 D5:4', 'C5:2 B4:1 A4:1 B4:2 G#4:2', 'A4:6 r:2',
  ],
  chords: [
    ['A2', 'C4', 'E4', 'A4'], ['E2', 'B3', 'E4', 'G#4'], ['A2', 'C4', 'E4', 'A4'], ['C3', 'C4', 'E4', 'G4'],
    ['D3', 'D4', 'F4', 'A4'], ['A2', 'C4', 'E4', 'A4'], ['E2', 'B3', 'E4', 'G#4'], ['A2', 'C4', 'E4', 'A4'],
    ['C3', 'C4', 'E4', 'G4'], ['D3', 'D4', 'F4', 'A4'], ['G2', 'B3', 'D4', 'G4'], ['C3', 'C4', 'E4', 'G4'],
    ['A2', 'C4', 'E4', 'A4'], ['D3', 'D4', 'F4', 'A4'], ['E2', 'B3', 'E4', 'G#4'], ['A2', 'C4', 'E4', 'A4'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.6], [2, 2, 0.6], [2, 3, 0.55], [4, 0, 0.75], [6, 1, 0.6], [6, 2, 0.6], [6, 3, 0.55]], drums: 'D.s.T.s.',
}

/** Floating Market Delta: what somebody sings who has a boat, a river and all day. */
const BOATMAN: Tune = {
  steps: 6, pace: 204, lead: 'reed', answer: 'oud', backing: 'oud', loud: 1.15,
  melody: [
    'G5:4 A5:2', 'G5:2 E5:2 F5:1 D5:1', 'E5:5 r:1', 'C5:2 D5:1 E5:3', 'F5:2 E5:1 D5:1 C5:2', 'D5:5 r:1', 'Bb4:2 A4:1 G4:3', 'C5:5 r:1',
    'E5:1 F5:1 G5:4', 'A5:2 Bb5:1 A5:1 G5:2', 'G5:1 F5:1 E5:4', 'D5:2 E5:1 F5:1 D5:2', 'C5:2 Bb4:1 A4:3', 'G4:2 A4:1 C5:3', 'E5:2 D5:1 Bb4:1 D5:2', 'C5:5 r:1',
  ],
  chords: [
    ['C2', 'C3', 'G3'], ['C2', 'C3', 'G3'], ['C2', 'C3', 'G3'], ['C2', 'C3', 'G3'], ['F2', 'F3', 'C4'], ['C2', 'C3', 'G3'], ['F2', 'F3', 'C4'], ['C2', 'C3', 'G3'],
    ['C2', 'C3', 'G3'], ['F2', 'F3', 'C4'], ['C2', 'C3', 'G3'], ['G2', 'D3', 'G3'], ['F2', 'F3', 'C4'], ['C2', 'C3', 'G3'], ['G2', 'D3', 'G3'], ['C2', 'C3', 'G3'],
  ],
  picking: [[0, 0, 1], [1, 2, 0.45], [3, 1, 0.6], [4, 2, 0.5], [5, 1, 0.4]], drums: 'D.TTsT',
}

/** Blue Tile Courts: seven beats to the bar, three and two and two. */
const COURTS: Tune = {
  steps: 7, pace: 288, lead: 'reed', answer: 'oud', backing: 'oud',
  melody: [
    'A4:3 Bb4:2 A4:2', 'G4:3 F4:2 G4:2', 'A4:3 C5:2 Bb4:2', 'A4:5 r:2', 'D5:3 C5:2 Bb4:2', 'C5:3 Bb4:2 A4:2', 'G4:1 A4:1 Bb4:1 A4:2 G4:2', 'F4:5 r:2',
    'D5:3 Eb5:2 D5:2', 'F5:3 Eb5:2 D5:2', 'C5:3 D5:2 C5:2', 'A4:5 r:2', 'Bb4:3 A4:2 G4:2', 'F4:3 G4:2 F4:2', 'Eb4:3 F4:2 Eb4:2', 'D4:5 r:2',
  ],
  chords: [
    ['D2', 'D3', 'A3'], ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['G2', 'D3', 'G3'], ['F2', 'C3', 'F3'], ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'],
    ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['F2', 'C3', 'F3'], ['D2', 'D3', 'A3'], ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'], ['C2', 'C3', 'G3'], ['D2', 'D3', 'A3'],
  ],
  picking: [[0, 0, 1], [2, 2, 0.5], [3, 1, 0.65], [5, 2, 0.6], [6, 1, 0.45]], drums: 'DsTD.T.',
}

/** By the place that each was written for. */
export const TUNES_ABROAD: Readonly<Record<string, Tune>> = {
  'bavaria-alpine': ALPS, 'provence-village': LAVENDER, 'quebec-harbor': KITCHEN, 'new-england-harbor': PORCH, 'cotswolds-green': MEADOW, 'bahia-bay': BAY,
  'sichuan-tea-hills': TERRACES, 'jaipur-bazaar': BAZAAR, 'bali-terraces': GONGS, 'volga-town': RIVER, 'bengal-river-market': BOATMAN, 'thatta-blue-courts': COURTS,
}
