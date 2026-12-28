import { kmTo, type At } from '../../../domain/world/land'
import type { WorldRegion } from '../../../generated/contracts'
import type { Tune } from '../../../platform/audio/world/tune'
import { TUNES_ABROAD } from './tunes-abroad'
import { TUNES_FARTHER } from './tunes-farther'

/** Music for the villages, written for this app in the manner of music from there. Bars are
 * written in steps; see `platform/audio/world/tune.ts`. Each still needs a listener from
 * the place it is meant to sound like. */

/** Oaxaca Valley: a slow son in six, the melody in thirds on a marimba. */
const VALLEY: Tune = {
  steps: 6, pace: 236, lead: 'marimba', answer: 'marimba', backing: 'nylon', loud: 0.8, thirds: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  melody: [
    'B4:2 D5:1 D5:2 E5:1', 'D5:3 B4:3', 'A4:2 C5:1 C5:2 D5:1', 'C5:3 A4:3',
    'F#4:2 A4:1 C5:2 B4:1', 'A4:2 B4:1 C5:2 A4:1', 'B4:2 D5:1 G5:2 F#5:1', 'G5:4 r:2',
    'G5:2 F#5:1 E5:2 D5:1', 'E5:3 D5:3', 'E5:2 G5:1 E5:2 C5:1', 'E5:4 r:2',
    'D5:2 B4:1 G4:2 B4:1', 'A4:2 C5:1 B4:2 A4:1', 'G4:4 r:2', 'r:6',
  ],
  chords: [
    ['G2', 'D4', 'G4', 'B4'], ['G2', 'D4', 'G4', 'B4'], ['D2', 'C4', 'F#4', 'A4'], ['A2', 'C4', 'F#4', 'A4'],
    ['D2', 'C4', 'F#4', 'A4'], ['A2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'], ['G2', 'D4', 'G4', 'B4'],
    ['G2', 'D4', 'G4', 'B4'], ['G2', 'D4', 'G4', 'B4'], ['C2', 'C4', 'E4', 'G4'], ['C2', 'C4', 'E4', 'G4'],
    ['G2', 'D4', 'G4', 'B4'], ['D2', 'C4', 'F#4', 'A4'], ['G2', 'D4', 'G4', 'B4'], ['G2', 'D4', 'G4', 'B4'],
  ],
  picking: [[0, 0, 1], [1, 1, 0.6], [2, 2, 0.8], [2, 3, 0.7], [3, 1, 0.55], [4, 2, 0.8], [4, 3, 0.7], [5, 1, 0.5]],
  drums: 's.sD.s',
}

/** Andalusia Coast: a guitar, down through A minor, G, F and E and back. */
const COAST: Tune = {
  steps: 8, pace: 208, lead: 'nylon', answer: 'nylon', backing: 'nylon',
  melody: [
    'E5:3 D5:1 C5:2 B4:2', 'D5:3 C5:1 B4:2 A4:2', 'C5:3 B4:1 A4:4', 'B4:6 r:2',
    'C5:2 D5:1 E5:3 F5:1 E5:1', 'D5:3 E5:1 D5:2 C5:2', 'C5:3 D5:1 C5:2 B4:2', 'G#4:2 A4:1 B4:5',
    'F5:3 E5:1 F5:2 A5:2', 'G5:1 F5:1 E5:6', 'E5:3 D5:1 E5:2 G5:2', 'F5:1 E5:1 D5:6',
    'D5:3 C5:1 D5:2 F5:2', 'E5:1 D5:1 C5:4 A4:2', 'B4:2 C5:1 B4:1 A4:2 G#4:2', 'E4:5 r:3',
  ],
  chords: [
    ['A2', 'E4', 'A4', 'C5'], ['G2', 'D4', 'G4', 'B4'], ['F2', 'C4', 'F4', 'A4'], ['E2', 'B3', 'E4', 'G#4'],
    ['A2', 'E4', 'A4', 'C5'], ['G2', 'D4', 'G4', 'B4'], ['F2', 'C4', 'F4', 'A4'], ['E2', 'B3', 'E4', 'G#4'],
    ['F2', 'C4', 'F4', 'A4'], ['C3', 'C4', 'E4', 'G4'], ['C3', 'C4', 'E4', 'G4'], ['G2', 'D4', 'G4', 'B4'],
    ['G2', 'D4', 'G4', 'B4'], ['F2', 'C4', 'F4', 'A4'], ['E2', 'B3', 'E4', 'G#4'], ['E2', 'B3', 'E4', 'G#4'],
  ],
  picking: [[0, 0, 1], [1, 1, 0.55], [2, 2, 0.6], [3, 3, 0.7], [4, 2, 0.55], [5, 1, 0.5], [6, 3, 0.65], [7, 2, 0.5]],
  drums: 'D.c..Dc.',
}

/** Levant Hills: an oud in maqam Bayati on D, whose second note lies between E flat and E. */
const HILLS: Tune = {
  steps: 8, pace: 184, lead: 'oud', answer: 'reed', backing: 'oud', loud: 1.35, tuning: { 'E~': -50 },
  melody: [
    'D4:3 E~4:1 F4:2 E~4:1 D4:1', 'G4:3 F4:1 E~4:2 D4:2', 'F4:2 G4:1 A4:1 G4:2 F4:2', 'E~4:2 F4:1 E~4:1 D4:4',
    'A4:3 G4:1 A4:2 Bb4:2', 'A4:2 G4:2 F4:2 G4:2', 'A4:2 C5:2 Bb4:1 A4:1 G4:2', 'A4:6 r:2',
    'D5:3 C5:1 Bb4:2 A4:2', 'Bb4:2 A4:1 G4:1 A4:4', 'G4:2 A4:1 G4:1 F4:2 E~4:2', 'F4:1 E~4:1 D4:6',
    'G4:3 A4:1 F4:2 G4:2', 'E~4:2 F4:2 D4:4', 'C4:2 D4:1 E~4:1 F4:1 E~4:1 D4:2', 'D4:5 r:3',
  ],
  // This music has no chords: the low strings hold the note it comes home to.
  chords: [
    ['D2', 'D3', 'A3'], ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'],
    ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'], ['D2', 'D3', 'A3'],
    ['G2', 'D3', 'G3'], ['G2', 'D3', 'G3'], ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'],
    ['G2', 'D3', 'G3'], ['D2', 'D3', 'A3'], ['C2', 'C3', 'G3'], ['D2', 'D3', 'A3'],
  ],
  picking: [[0, 0, 1], [0, 1, 0.7], [3, 2, 0.45], [4, 1, 0.6], [6, 2, 0.5], [7, 1, 0.4]],
  // Maqsum, the beat most dances there share.
  drums: 'DT.TD.T.',
}

/** Caravan Oasis: a low lute that keeps circling, five notes, and clappers in six. */
const OASIS: Tune = {
  steps: 6, pace: 252, lead: 'oud', answer: 'oud', backing: 'nylon',
  melody: [
    'A4:2 G4:1 F4:2 D4:1', 'F4:3 r:3', 'G4:2 A4:1 C5:2 A4:1', 'G4:3 r:3',
    'D5:2 C5:1 A4:2 G4:1', 'A4:2 C5:1 A4:3', 'G4:2 F4:1 G4:2 F4:1', 'D4:4 r:2',
    'D4:1 F4:1 G4:1 A4:3', 'C5:1 A4:1 G4:1 A4:3', 'D5:3 C5:2 A4:1', 'C5:2 A4:1 G4:3',
    'A4:2 G4:1 F4:2 G4:1', 'F4:2 D4:1 C4:3', 'D4:2 F4:1 G4:2 F4:1', 'D4:4 r:2',
  ],
  chords: [
    ['D2', 'A2', 'F3', 'D3'], ['D2', 'A2', 'G3', 'F3'], ['D2', 'A2', 'F3', 'D3'], ['C2', 'G2', 'E3', 'C3'],
    ['D2', 'A2', 'F3', 'D3'], ['D2', 'A2', 'G3', 'F3'], ['C2', 'G2', 'E3', 'C3'], ['D2', 'A2', 'F3', 'D3'],
  ],
  picking: [[0, 0, 1], [2, 1, 0.8], [3, 2, 0.8], [4, 3, 0.6], [5, 1, 0.7]],
  drums: 'Dss.Ts',
}

/** The map: bells over long chords, with nowhere to be. */
const MAP: Tune = {
  steps: 8, pace: 132, lead: 'bell', answer: 'reed', backing: 'nylon', loud: 1.3,
  melody: [
    'E5:4 G5:4', 'B5:6 A5:2', 'G5:4 E5:4', 'D5:6 r:2', 'C5:4 E5:4', 'G5:6 F#5:2', 'E5:8', 'r:8',
    'A5:4 G5:4', 'E5:6 D5:2', 'E5:4 B4:4', 'D5:6 r:2', 'C5:4 D5:4', 'E5:4 G5:4', 'E5:8', 'r:8',
  ],
  chords: [
    ['C3', 'G3', 'E4', 'B4'], ['G2', 'D4', 'G4', 'B4'], ['A2', 'E4', 'G4', 'C5'], ['D3', 'A3', 'F#4', 'A4'],
    ['C3', 'G3', 'E4', 'G4'], ['G2', 'D4', 'G4', 'B4'], ['E2', 'B3', 'G4', 'B4'], ['E2', 'B3', 'G4', 'B4'],
    ['F2', 'C4', 'A4', 'E5'], ['A2', 'E4', 'G4', 'C5'], ['G2', 'D4', 'G4', 'B4'], ['D3', 'A3', 'F#4', 'A4'],
    ['F2', 'C4', 'A4', 'E5'], ['G2', 'D4', 'G4', 'B4'], ['C3', 'G3', 'E4', 'B4'], ['C3', 'G3', 'E4', 'B4'],
  ],
  picking: [[0, 0, 0.8], [1, 1, 0.5], [2, 2, 0.55], [3, 3, 0.6], [5, 2, 0.45], [6, 1, 0.4]],
  drums: '........',
}

export const TUNES: Readonly<Record<string, Tune>> = {
  'oaxaca-valley': VALLEY,
  'andalusia-coast': COAST,
  'levant-hills': HILLS,
  'maghreb-oasis': OASIS,
  ...TUNES_ABROAD, ...TUNES_FARTHER,
  map: MAP,
}

/** What is played at a place: the music that was written for it, or else for the nearest one that has some. */
export function tuneAt(at: At, regionId: string, regions: readonly Pick<WorldRegion, 'id' | 'coordinates'>[]): Tune {
  const own = TUNES[regionId]
  if (own) return own
  const near = regions.filter(({ id }) => id in TUNES).map(({ id, coordinates }) => ({ id, km: kmTo(at, coordinates) })).sort((a, b) => a.km - b.km)[0]
  return near ? TUNES[near.id] : MAP
}
