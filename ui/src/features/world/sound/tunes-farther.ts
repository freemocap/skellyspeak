import type { Tune } from '../../../platform/audio/world/tune'

/** Music for the villages that opened on 27 December 2026, written for this app like the pieces in `tunes.ts`, each eight
 * bars long. None of it is a tune that exists; what it borrows are the scales, the beats and the ways to play. */

const [G, C, D, D7, A, A7, F] = [['G2', 'D4', 'G4', 'B4'], ['C2', 'C4', 'E4', 'G4'], ['D2', 'D4', 'F#4', 'A4'], ['D2', 'C4', 'F#4', 'A4'], ['A2', 'E4', 'A4', 'C#5'], ['A2', 'E4', 'G4', 'C#5'], ['F2', 'C4', 'F4', 'A4']]
const [Am, Em, Dm, Gm, Cm, Bm, E] = [['A2', 'C4', 'E4', 'A4'], ['E2', 'B3', 'E4', 'G4'], ['D2', 'D4', 'F4', 'A4'], ['G2', 'D4', 'G4', 'Bb4'], ['C3', 'Eb4', 'G4', 'C5'], ['B2', 'D4', 'F#4', 'B4'], ['E2', 'B3', 'E4', 'G#4']]
/** Nothing but the lowest note and its fifth, for music that stays over one note. */
const [onD, onA, onG, onC, onE] = [['D2', 'A3', 'D4'], ['A2', 'E3', 'A3'], ['G2', 'D3', 'G3'], ['C2', 'G3', 'C4'], ['E2', 'B3', 'E4']]

const WALTZ: Tune['picking'] = [[0, 0, 1], [2, 1, 0.7], [2, 2, 0.6], [4, 1, 0.6], [4, 2, 0.5]]
const JIG: Tune['picking'] = [[0, 0, 1], [2, 1, 0.55], [2, 2, 0.5], [3, 0, 0.7], [5, 1, 0.5], [5, 2, 0.45]]
const POLKA: Tune['picking'] = [[0, 0, 1], [2, 1, 0.6], [2, 2, 0.55], [4, 0, 0.8], [6, 1, 0.55], [6, 2, 0.5]]
const PLUCKED: Tune['picking'] = [[0, 0, 1], [2, 1, 0.6], [4, 2, 0.6], [6, 1, 0.5]]

/** Tuscan Ridge: a song for two over the hills, six to the bar. */
const RIDGE: Tune = {
  steps: 6, pace: 260, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.8,
  melody: ['A4:2 D5:1 F#5:2 E5:1', 'D5:2 C#5:1 B4:3', 'B4:2 C#5:1 D5:2 B4:1', 'A4:4 r:2', 'A4:2 D5:1 F#5:2 G5:1', 'A5:2 G5:1 F#5:2 D5:1', 'G5:1 F#5:1 E5:1 C#5:2 A4:1', 'D5:4 r:2'],
  chords: [D, G, Em, A, D, D, A7, D], picking: JIG, drums: 'D.sT.s',
}
/** Cedar Lanes: a zither in a garden, with room around every note. */
const LANES: Tune = {
  steps: 8, pace: 190, lead: 'nylon', answer: 'bell', backing: 'nylon', loud: 0.9,
  melody: ['A4:3 Bb4:1 A4:2 G4:2', 'Eb4:2 D4:4 r:2', 'D5:2 Eb5:1 D5:1 Bb4:2 A4:2', 'G4:2 A4:4 r:2', 'D5:3 Eb5:1 G5:2 Eb5:2', 'D5:2 Bb4:1 A4:1 G4:2 Eb4:2', 'G4:1 A4:1 Bb4:2 A4:2 G4:2', 'D4:6 r:2'],
  chords: [onD, onG, onD, onG, onD, onG, onG, onD], picking: [[0, 0, 0.8], [4, 1, 0.45], [6, 2, 0.4]], drums: 's.......',
}
/** Busan Cove: a rowing song that leans on the first of every three. */
const OARS: Tune = {
  steps: 6, pace: 232, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.82,
  melody: ['A4:2 C5:1 D5:2 E5:1', 'D5:3 C5:1 A4:2', 'G4:2 A4:1 C5:3', 'A4:4 r:2', 'E5:2 G5:1 E5:2 D5:1', 'C5:2 D5:1 A4:3', 'C5:1 D5:1 C5:1 A4:2 G4:1', 'A4:4 r:2'],
  chords: [onA, onA, onG, onA, onA, onA, onG, onA], picking: [[0, 0, 1], [2, 1, 0.5], [3, 2, 0.6], [5, 1, 0.45]], drums: 'D.sT.s',
}
/** Harbor Terrace: evening over the water, on five notes. */
const FERRIES: Tune = {
  steps: 8, pace: 250, lead: 'bell', answer: 'nylon', backing: 'nylon', loud: 0.75,
  melody: ['D5:2 E5:1 F#5:1 A5:2 F#5:2', 'E5:2 D5:1 B4:1 D5:4', 'A4:2 B4:1 D5:1 E5:2 D5:2', 'B4:4 A4:2 r:2', 'F#5:2 A5:1 B5:1 A5:2 F#5:2', 'E5:1 F#5:1 E5:1 D5:1 B4:4', 'A4:1 B4:1 D5:2 F#5:1 E5:1 D5:2', 'D5:6 r:2'],
  chords: [D, onA, D, Bm, D, onA, onA, D], picking: PLUCKED, drums: 's.s.s.s.',
}
/** Aegean Cove: a round dance in seven, one long step and two short ones. */
const ISLANDERS: Tune = {
  steps: 7, pace: 330, lead: 'oud', answer: 'reed', backing: 'nylon', loud: 0.8,
  melody: ['D5:3 C5:2 Bb4:2', 'A4:3 Bb4:2 C5:2', 'D5:3 Eb5:2 D5:2', 'C5:5 r:2', 'G5:3 F5:2 Eb5:2', 'D5:3 C5:2 Bb4:2', 'A4:2 Bb4:1 A4:2 F#4:2', 'G4:5 r:2'],
  chords: [Gm, F, Gm, F, Cm, Gm, D, Gm], picking: [[0, 0, 1], [3, 1, 0.6], [3, 2, 0.55], [5, 1, 0.6], [5, 2, 0.5]], drums: 'D.sT.T.',
}
/** Backwater Landing: a long boat, and everybody at the oars together. */
const LONGBOAT: Tune = {
  steps: 8, pace: 340, lead: 'reed', answer: 'marimba', backing: 'nylon', loud: 0.8,
  melody: ['C5:1 C5:1 D5:1 C5:1 A4:2 G4:2', 'F4:1 G4:1 A4:1 C5:1 A4:2 r:2', 'C5:1 C5:1 D5:1 F5:1 D5:2 C5:2', 'A4:1 C5:1 A4:1 G4:1 F4:2 r:2', 'F5:2 D5:1 F5:1 G5:2 F5:2', 'D5:1 F5:1 D5:1 C5:1 A4:4', 'G4:1 A4:1 C5:1 A4:1 G4:1 F4:1 D4:2', 'F4:6 r:2'],
  chords: [onC, F, onC, F, F, Dm, onC, F], picking: PLUCKED, drums: 'D.TsD.T.',
}
/** Lantern Moat Town: wooden bars and small bells, steady as a procession. */
const MOAT: Tune = {
  steps: 8, pace: 300, lead: 'marimba', answer: 'bell', backing: 'marimba', loud: 0.75,
  melody: ['C5:1 D5:1 E5:1 G5:1 E5:1 D5:1 C5:2', 'A4:1 C5:1 D5:1 C5:1 A4:1 G4:1 A4:2', 'C5:1 D5:1 E5:1 D5:1 C5:1 A4:1 G4:2', 'E4:1 G4:1 A4:2 G4:2 r:2', 'E5:1 G5:1 A5:1 G5:1 E5:1 D5:1 E5:2', 'D5:1 E5:1 D5:1 C5:1 A4:4', 'G4:1 A4:1 C5:1 D5:1 E5:1 D5:1 C5:1 A4:1', 'C5:6 r:2'],
  chords: [onC, Am, onC, onC, onC, Am, onG, onC], picking: [[0, 0, 0.9], [2, 1, 0.5], [4, 2, 0.6], [6, 1, 0.5]], drums: 'sssss.s.',
}
/** Sunstone Terrace: nine to the bar, two and two and two and three. */
const SUNSTONE: Tune = {
  steps: 9, pace: 360, lead: 'oud', answer: 'reed', backing: 'nylon', loud: 0.82,
  melody: ['D5:2 Eb5:2 F#5:2 G5:3', 'F#5:2 Eb5:2 D5:5', 'C5:2 D5:2 Eb5:2 D5:3', 'C5:2 Bb4:2 A4:5', 'A4:2 D5:2 F#5:2 A5:3', 'G5:2 F#5:2 Eb5:2 F#5:3', 'G5:1 F#5:1 Eb5:2 D5:2 C5:3', 'D5:7 r:2'],
  chords: [onD, onD, onC, onA, onD, onG, onC, onD], picking: [[0, 0, 1], [2, 1, 0.5], [4, 0, 0.7], [6, 1, 0.6], [8, 2, 0.45]], drums: 'D.T.D.T.s',
}
/** Lantern River Town: a lullaby that sways like something on the water. */
const PAPER: Tune = {
  steps: 8, pace: 240, lead: 'nylon', answer: 'bell', backing: 'nylon', loud: 0.85,
  melody: ['D5:3 F5:1 G5:2 F5:2', 'D5:2 C5:1 A4:1 C5:4', 'A4:2 C5:1 D5:1 F5:2 D5:2', 'C5:2 A4:4 r:2', 'G5:3 A5:1 G5:2 F5:2', 'D5:1 F5:1 G5:1 F5:1 D5:4', 'C5:2 D5:1 C5:1 A4:2 G4:2', 'D5:6 r:2'],
  chords: [Dm, onC, Dm, F, onC, Dm, onC, Dm], picking: PLUCKED, drums: 's...s...',
}
/** Carpathian Meadow: a quick dance with a raised fourth, for a pipe and a dulcimer. */
const SHEPHERDS: Tune = {
  steps: 8, pace: 400, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.8,
  melody: ['A4:1 B4:1 C5:1 Eb5:1 E5:2 E5:2', 'F#5:1 E5:1 Eb5:1 C5:1 B4:2 A4:2', 'A4:1 B4:1 C5:1 Eb5:1 E5:1 F#5:1 G5:1 E5:1', 'Eb5:1 C5:1 B4:1 C5:1 A4:2 r:2', 'A5:2 G5:1 F#5:1 E5:2 E5:2', 'G5:1 F#5:1 E5:1 Eb5:1 C5:2 E5:2', 'E5:1 Eb5:1 C5:1 B4:1 C5:1 B4:1 A4:1 G4:1', 'A4:4 r:4'],
  chords: [Am, onA, Am, onA, Am, onC, Am, Am], picking: POLKA, drums: 'DsTsDsTs',
}
/** Masurian Lakes: three to the bar, with the weight on the second. */
const LAKES: Tune = {
  steps: 6, pace: 330, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.82,
  melody: ['G4:1 B4:1 D5:3 B4:1', 'C#5:1 D5:1 E5:2 D5:2', 'B4:1 D5:1 G5:3 E5:1', 'D5:2 B4:2 r:2', 'E5:1 F#5:1 G5:3 E5:1', 'D5:1 C#5:1 D5:2 B4:2', 'A4:1 B4:1 C5:2 A4:2', 'G4:4 r:2'],
  chords: [G, onA, G, G, C, G, D7, G], picking: [[0, 0, 0.9], [2, 1, 0.8], [2, 2, 0.75], [4, 1, 0.5]], drums: 'D.T.s.',
}
/** Bohemian Paradise: a polka for a band in the garden of an inn. */
const INN: Tune = {
  steps: 8, pace: 390, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.78, thirds: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'],
  melody: ['F#5:2 F#5:1 G5:1 A5:2 F#5:2', 'E5:2 E5:1 F#5:1 G5:2 E5:2', 'A4:1 C#5:1 E5:1 G5:1 F#5:2 E5:2', 'D5:2 F#5:2 D5:2 r:2', 'B4:2 D5:1 G5:1 B5:2 G5:2', 'A5:2 F#5:1 D5:1 A4:4', 'E5:1 F#5:1 E5:1 D5:1 C#5:1 B4:1 A4:1 C#5:1', 'D5:4 r:4'],
  chords: [D, A7, A7, D, G, D, A7, D], picking: POLKA, drums: 'D.T.D.T.',
}
/** Tatra Foothills: a shepherd's pipe with its bright fourth, over one long note. */
const FOOTHILLS: Tune = {
  steps: 8, pace: 280, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.75,
  melody: ['A5:3 G#5:1 F#5:2 E5:2', 'D5:2 E5:1 F#5:1 E5:4', 'F#5:2 G#5:1 A5:1 B5:2 A5:2', 'G#5:1 F#5:1 E5:4 r:2', 'A5:2 B5:1 A5:1 G#5:2 F#5:2', 'E5:2 F#5:1 E5:1 D5:4', 'A4:1 D5:1 E5:1 F#5:1 G#5:1 F#5:1 E5:2', 'D5:6 r:2'],
  chords: [onD, onD, onD, onE, onA, onA, onA, onD], picking: [[0, 0, 1], [3, 1, 0.5], [4, 2, 0.6], [7, 1, 0.4]], drums: 'D...T.s.',
}
/** Dalmatian Coast: voices in thirds on a stone quay in the evening. */
const QUAY: Tune = {
  steps: 6, pace: 200, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.8, thirds: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  melody: ['B4:3 C5:1 D5:2', 'D5:2 C5:2 B4:2', 'A4:3 B4:1 C5:2', 'B4:4 r:2', 'D5:3 E5:1 D5:2', 'G5:2 F#5:2 E5:2', 'D5:2 C5:2 A4:2', 'G4:4 r:2'],
  chords: [G, G, D7, G, G, C, D7, G], picking: WALTZ, drums: 's.....',
}
/** Šumadija Orchards: a ring of dancers, small quick steps under the plum trees. */
const PLUMS: Tune = {
  steps: 8, pace: 430, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.76,
  melody: ['D5:1 E5:1 D5:1 C5:1 B4:1 C5:1 D5:2', 'E5:1 D5:1 C5:1 B4:1 A4:2 A4:2', 'C5:1 D5:1 E5:1 F#5:1 G5:1 F#5:1 E5:1 D5:1', 'B4:1 D5:1 B4:1 A4:1 G4:2 r:2', 'G5:1 A5:1 G5:1 F#5:1 E5:1 F#5:1 G5:2', 'E5:1 G5:1 E5:1 D5:1 C5:2 E5:2', 'D5:1 C5:1 B4:1 A4:1 B4:1 C5:1 A4:1 F#4:1', 'G4:4 r:4'],
  chords: [G, Am, C, G, C, C, D7, G], picking: POLKA, drums: 'DsTsDsTs',
}
/** Pliva Watermills: a slow song beside the water, that takes its time before it turns home. */
const MILLS: Tune = {
  steps: 8, pace: 176, lead: 'reed', answer: 'oud', backing: 'nylon', loud: 0.85,
  melody: ['A4:2 D5:3 E5:1 F5:2', 'E5:2 D5:2 C#5:2 D5:2', 'F5:3 G5:1 F5:2 E5:2', 'D5:2 C#5:1 Bb4:1 A4:2 r:2', 'A5:3 G5:1 F5:2 E5:2', 'G5:2 F5:1 E5:1 F5:2 D5:2', 'E5:1 F5:1 E5:1 D5:1 C#5:2 Bb4:2', 'D5:5 r:3'],
  chords: [Dm, A7, Dm, onA, F, Gm, A7, Dm], picking: PLUCKED, drums: 'D...s...',
}
/** Windmill Polder: a street organ, turned by hand. */
const ORGAN: Tune = {
  steps: 6, pace: 300, lead: 'bell', answer: 'reed', backing: 'nylon', loud: 0.7,
  melody: ['E5:2 G5:2 E5:2', 'D5:1 E5:1 F5:2 D5:2', 'B4:2 D5:2 G5:2', 'E5:4 r:2', 'A5:2 G5:1 F5:1 E5:2', 'F5:2 E5:1 D5:1 C5:2', 'B4:1 C5:1 D5:2 B4:2', 'C5:4 r:2'],
  chords: [C, onG, G, C, F, Dm, G, C], picking: WALTZ, drums: 'D.s.s.',
}
/** Lake Siljan: a fiddler's dance in three, light on its feet and a little sad. */
const FIDDLER: Tune = {
  steps: 6, pace: 270, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.82,
  melody: ['A4:1 D5:1 F5:2 E5:1 D5:1', 'C#5:2 E5:2 A4:2', 'A4:1 D5:1 F5:1 G5:1 A5:2', 'G5:1 F5:1 E5:2 r:2', 'F5:1 A5:1 G5:1 F5:1 E5:2', 'D5:1 F5:1 E5:1 D5:1 C5:2', 'Bb4:1 D5:1 C#5:1 E5:1 D5:1 C#5:1', 'D5:4 r:2'],
  chords: [Dm, A7, Dm, onC, F, Dm, Gm, Dm], picking: WALTZ, drums: 'D.s.T.',
}
/** Hardanger Fjord: a leaping dance over strings that keep on ringing. */
const FJORD: Tune = {
  steps: 6, pace: 320, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.78,
  melody: ['D5:1 F#5:1 A5:1 G#5:2 F#5:1', 'E5:1 F#5:1 G#5:1 A5:3', 'B5:1 A5:1 G#5:1 F#5:2 E5:1', 'D5:1 E5:1 F#5:1 E5:3', 'A4:1 D5:1 F#5:1 E5:2 D5:1', 'F#5:1 G#5:1 A5:1 F#5:2 D5:1', 'E5:1 D5:1 E5:1 F#5:1 E5:1 C#5:1', 'D5:4 r:2'],
  chords: [onD, onA, onE, onA, onD, onD, onA, onD], picking: JIG, drums: 'D.sT.s',
}
/** Skagen Dunes: two steps and a hop, with the wind behind. */
const DUNES: Tune = {
  steps: 8, pace: 370, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.8,
  melody: ['D5:2 G5:1 F#5:1 E5:1 D5:1 B4:2', 'C5:1 E5:1 D5:1 C5:1 B4:2 G4:2', 'A4:1 B4:1 C5:1 D5:1 E5:1 F#5:1 G5:1 E5:1', 'D5:2 A4:2 D5:2 r:2', 'B4:1 D5:1 G5:1 B5:1 A5:2 G5:2', 'E5:1 G5:1 F#5:1 E5:1 D5:2 B4:2', 'C5:1 B4:1 A4:1 C5:1 B4:1 A4:1 G4:1 F#4:1', 'G4:4 r:4'],
  chords: [G, C, Am, D, G, C, D7, G], picking: POLKA, drums: 'DsTsDsTs',
}
/** Danube Delta: reeds, a slow river, and a dance that hides a sharp fourth. */
const REEDS: Tune = {
  steps: 6, pace: 290, lead: 'oud', answer: 'reed', backing: 'nylon', loud: 0.8,
  melody: ['A5:2 G#5:1 F5:2 E5:1', 'D5:2 E5:1 F5:3', 'G#5:1 A5:1 G#5:1 F5:2 E5:1', 'D5:4 r:2', 'D5:1 E5:1 F5:1 A5:2 F5:1', 'E5:1 F5:1 E5:1 D5:2 A4:1', 'C5:2 D5:1 E5:1 F5:1 E5:1', 'D5:4 r:2'],
  chords: [Dm, Dm, onD, Dm, F, onA, onC, Dm], picking: JIG, drums: 'D.sTs.',
}
/** Costa Brava Cove: hands joined in a ring, six to the bar, counted carefully. */
const RING: Tune = {
  steps: 6, pace: 340, lead: 'reed', answer: 'bell', backing: 'nylon', loud: 0.76,
  melody: ['D5:2 E5:1 D5:2 B4:1', 'G4:2 A4:1 B4:3', 'C5:2 D5:1 C5:2 A4:1', 'B4:4 r:2', 'G5:2 F#5:1 E5:2 D5:1', 'E5:2 G5:1 D5:3', 'C5:1 B4:1 A4:1 D5:2 F#4:1', 'G4:4 r:2'],
  chords: [G, G, Am, G, C, C, D7, G], picking: JIG, drums: 'D.sT.s',
}
/** Rías Baixas: a miller's dance on a pipe that never runs out of breath. */
const MILLER: Tune = {
  steps: 6, pace: 350, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.74,
  melody: ['A4:1 C#5:1 E5:1 A5:2 G5:1', 'F#5:1 E5:1 D5:1 E5:3', 'D5:1 F#5:1 E5:1 D5:1 C#5:1 B4:1', 'C#5:1 B4:1 A4:1 B4:3', 'E5:1 F#5:1 G5:1 F#5:2 E5:1', 'D5:1 E5:1 F#5:1 E5:1 D5:1 C#5:1', 'B4:1 C#5:1 D5:1 C#5:1 B4:1 G4:1', 'A4:4 r:2'],
  chords: [A, D, D, onA, onE, D, onG, A], picking: JIG, drums: 'DsTDsT',
}
/** Balaton Uplands: a slow dance that begins high and comes down step by step. */
const UPLANDS: Tune = {
  steps: 8, pace: 260, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 0.85,
  melody: ['A5:1 G5:3 E5:1 D5:3', 'E5:1 G5:3 E5:2 r:2', 'D5:1 C5:3 A4:1 C5:3', 'D5:1 E5:3 D5:2 r:2', 'E5:1 D5:3 C5:1 A4:3', 'G4:1 A4:3 C5:2 D5:2', 'E5:1 D5:1 C5:2 A4:1 G4:3', 'A4:4 r:4'],
  chords: [onA, Em, Dm, onG, Am, onC, Em, Am], picking: PLUCKED, drums: 'D.s.T.s.',
}
/** Saimaa Shore: five to the bar, on a small harp by the lake. */
const KANTELE: Tune = {
  steps: 10, pace: 330, lead: 'bell', answer: 'nylon', backing: 'nylon', loud: 0.78,
  melody: ['A4:2 B4:2 C5:2 D5:2 E5:2', 'D5:2 C5:2 B4:2 A4:4', 'E5:2 E5:2 D5:2 C5:2 B4:2', 'C5:2 B4:2 A4:4 r:2', 'E5:2 G5:2 F5:2 E5:2 D5:2', 'C5:2 D5:2 E5:2 A4:4', 'B4:2 C5:2 D5:2 B4:2 G4:2', 'A4:2 A4:2 A4:4 r:2'],
  chords: [Am, onG, onE, Am, onC, F, onG, Am], picking: [[0, 0, 0.9], [2, 1, 0.5], [4, 2, 0.55], [6, 1, 0.5], [8, 2, 0.45]], drums: 's.........',
}
/** Saaremaa Island: a flat-footed waltz between juniper bushes. */
const JUNIPER: Tune = {
  steps: 6, pace: 340, lead: 'reed', answer: 'bell', backing: 'nylon', loud: 0.78,
  melody: ['D5:1 E5:1 F#5:2 F#5:2', 'E5:1 F#5:1 G5:2 E5:2', 'C#5:1 D5:1 E5:2 G5:2', 'F#5:2 D5:2 r:2', 'A5:2 F#5:1 A5:1 G5:2', 'G5:2 E5:1 G5:1 F#5:2', 'E5:1 D5:1 C#5:1 B4:1 A4:2', 'D5:4 r:2'],
  chords: [D, A7, A7, D, D, A7, A7, D], picking: WALTZ, drums: 'D.T.T.',
}
/** Rose Valley: seven to the bar, two and two and three, faster than it looks. */
const ROSES: Tune = {
  steps: 7, pace: 420, lead: 'reed', answer: 'oud', backing: 'nylon', loud: 0.76,
  melody: ['A4:2 Bb4:2 C#5:2 D5:1', 'E5:2 D5:2 C#5:3', 'D5:1 E5:1 F5:2 E5:2 D5:1', 'C#5:2 Bb4:2 A4:3', 'A5:2 G5:2 F5:2 E5:1', 'F5:2 E5:2 D5:3', 'C#5:1 D5:1 E5:1 D5:1 C#5:1 Bb4:2', 'A4:5 r:2'],
  chords: [onA, onA, Dm, onA, Dm, Dm, onG, onA], picking: [[0, 0, 1], [2, 1, 0.6], [4, 0, 0.75], [6, 1, 0.5]], drums: 'D.T.Ds.',
}
/** Ohrid Lakeside: a walk along the water in seven, slow enough for everybody. */
const PROMENADE: Tune = {
  steps: 7, pace: 250, lead: 'nylon', answer: 'reed', backing: 'nylon', loud: 0.84,
  melody: ['E5:3 D5:2 C5:2', 'B4:3 C5:2 D5:2', 'C5:3 B4:2 A4:2', 'B4:5 r:2', 'A5:3 G5:2 F5:2', 'E5:3 F5:2 D5:2', 'E5:1 D5:1 C5:1 B4:2 G#4:2', 'A4:5 r:2'],
  chords: [Am, onG, Am, E, F, onC, E, Am], picking: [[0, 0, 1], [3, 1, 0.55], [5, 2, 0.55]], drums: 'D.sT.T.',
}
/** Braslaw Lakes: a cradle song in three, for a pipe over still water. */
const CRADLE: Tune = {
  steps: 6, pace: 210, lead: 'reed', answer: 'bell', backing: 'nylon', loud: 0.8,
  melody: ['B4:2 E5:2 F#5:2', 'G5:3 F#5:1 E5:2', 'D5:2 E5:1 D5:1 B4:2', 'A4:2 B4:2 r:2', 'E5:2 G5:2 A5:2', 'B5:2 A5:1 G5:1 F#5:2', 'E5:1 F#5:1 D5:2 B4:2', 'E5:4 r:2'],
  chords: [Em, Em, G, onE, C, onG, Bm, Em], picking: WALTZ, drums: 's.....',
}

/** Zagorje Hills: a waltz for a long table under the vines. */
const VINES: Tune = {
  steps: 6, pace: 290, lead: 'reed', answer: 'nylon', backing: 'nylon', loud: 0.78, thirds: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
  melody: ['D5:3 B4:1 D5:2', 'G5:2 F#5:1 E5:3', 'E5:2 C5:1 E5:1 D5:2', 'B4:4 r:2', 'A4:1 B4:1 C5:2 E5:2', 'D5:2 B4:1 A4:1 G4:2', 'F#4:1 A4:1 C5:1 B4:1 A4:2', 'G4:4 r:2'],
  chords: [G, C, C, G, Am, G, D7, G], picking: WALTZ, drums: 'D.s.s.',
}

/** Konkan Hills: a monsoon raga melody over a steady drone, seven steps to the bar. */
const MONSOON: Tune = {
  steps: 7, pace: 280, lead: 'reed', answer: 'oud', backing: 'nylon', loud: 0.8,
  melody: ['D5:2 F#5:2 A5:3', 'G5:2 F#5:2 E5:3', 'F#5:2 E5:2 D5:3', 'E5:4 r:3', 'A5:2 B5:2 A5:3', 'G5:2 F#5:2 E5:3', 'D5:2 E5:2 F#5:1 E5:2', 'D5:5 r:2'],
  chords: [onD, onG, onD, onA, onD, onG, onA, onD], picking: [[0, 0, 1], [3, 1, 0.55], [5, 2, 0.55]], drums: 'D.T.Ds.',
}
/** Melaka Straits: a swaying joget in six, bright and unhurried by the harbor. */
const JOGET: Tune = {
  steps: 6, pace: 320, lead: 'marimba', answer: 'reed', backing: 'nylon', loud: 0.78,
  melody: ['E5:2 G5:1 A5:2 G5:1', 'E5:2 D5:1 C5:3', 'D5:2 E5:1 G5:2 E5:1', 'D5:4 r:2', 'A5:2 G5:1 E5:2 D5:1', 'E5:2 G5:1 A5:3', 'G5:2 E5:1 D5:2 B4:1', 'C5:4 r:2'],
  chords: [C, C, G, G, Am, C, G, C], picking: JIG, drums: 'D.sT.s',
}
/** Shiraz Gardens: a Persian lute in six, ornamenting a minor mode over a long pedal. */
const CYPRESS: Tune = {
  steps: 6, pace: 240, lead: 'oud', answer: 'reed', backing: 'oud', loud: 0.84,
  melody: ['A4:2 Bb4:1 C#5:2 D5:1', 'E5:2 D5:1 C#5:3', 'D5:2 C#5:1 Bb4:2 A4:1', 'G4:4 r:2', 'F5:2 E5:1 D5:2 C#5:1', 'D5:2 Bb4:1 A4:3', 'Bb4:1 A4:1 G4:1 F4:2 E4:1', 'D4:4 r:2'],
  chords: [onD, onA, Dm, onG, Dm, onA, onG, onD], picking: [[0, 0, 1], [2, 1, 0.65], [4, 2, 0.6], [5, 1, 0.45]], drums: 'D.Ts.T',
}
/** Taal Shores: a warm serenade in three, guitars strumming beside the lake. */
const HARANA: Tune = {
  steps: 6, pace: 248, lead: 'nylon', answer: 'nylon', backing: 'nylon', loud: 0.84, thirds: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
  melody: ['E5:3 F5:1 G5:2', 'A5:3 G5:1 E5:2', 'D5:3 E5:1 F5:2', 'E5:4 r:2', 'G5:3 A5:1 G5:2', 'F5:2 E5:2 D5:2', 'E5:2 D5:2 B4:2', 'C5:4 r:2'],
  chords: [C, C, G, C, C, F, G, C], picking: WALTZ, drums: 's.s.s.',
}
/** Pokhara Lakeside: a bright mountain flute on five notes over a crisp hand drum. */
const HIMALAYA: Tune = {
  steps: 8, pace: 310, lead: 'reed', answer: 'bell', backing: 'nylon', loud: 0.78,
  melody: ['G4:2 A4:1 B4:1 D5:2 E5:2', 'D5:2 B4:1 A4:1 G4:4', 'D5:2 E5:1 G5:1 E5:2 D5:2', 'B4:4 A4:2 r:2', 'G5:2 E5:1 D5:1 B4:2 A4:2', 'B4:2 D5:1 E5:1 D5:4', 'B4:1 A4:1 G4:2 A4:2 B4:2', 'G4:6 r:2'],
  chords: [onG, G, onD, onA, G, onD, Em, onG], picking: PLUCKED, drums: 'D.TsD.s.',
}
/** Lamu Harbor: coastal taarab on an oud and wooden bars, light and rhythmic. */
const DHOW: Tune = {
  steps: 8, pace: 290, lead: 'oud', answer: 'marimba', backing: 'nylon', loud: 0.82,
  melody: ['G4:2 B4:1 D5:1 E5:2 D5:2', 'C5:2 B4:1 A4:1 B4:4', 'D5:2 E5:1 F#5:1 G5:2 E5:2', 'D5:4 r:4', 'G5:2 F#5:1 E5:1 D5:2 B4:2', 'C5:2 D5:1 E5:1 D5:4', 'B4:1 C5:1 D5:2 B4:2 A4:2', 'G4:6 r:2'],
  chords: [G, Am, D7, G, G, C, D7, G], picking: POLKA, drums: 'D.T.sDT.',
}
/** Alatau Foothills: a galloping steppe dombra rhythm, bright and driving. */
const STEPPE: Tune = {
  steps: 8, pace: 380, lead: 'oud', answer: 'oud', backing: 'nylon', loud: 0.8,
  melody: ['D5:1 D5:1 E5:1 F5:1 A5:2 G5:2', 'F5:1 E5:1 D5:1 C5:1 D5:4', 'A4:1 C5:1 D5:1 F5:1 G5:2 F5:2', 'E5:2 C5:2 D5:2 r:2', 'A5:1 A5:1 G5:1 F5:1 E5:2 D5:2', 'F5:1 G5:1 F5:1 E5:1 D5:4', 'C5:1 D5:1 E5:1 F5:1 E5:2 C5:2', 'D5:4 r:4'],
  chords: [onD, Dm, onC, onA, Dm, onG, onC, onD], picking: POLKA, drums: 'DsTsDsTs',
}
/** Sevan Shore: a warm reed song over a low drone, unhurried by the mountain lake. */
const DUDUK: Tune = {
  steps: 6, pace: 186, lead: 'reed', answer: 'oud', backing: 'nylon', loud: 0.86,
  melody: ['A4:3 Bb4:1 A4:2', 'G4:2 F4:2 E4:2', 'A4:2 C5:2 Bb4:2', 'A4:4 r:2', 'D5:3 C5:1 Bb4:2', 'A4:2 G4:2 F4:2', 'G4:2 F4:2 E4:2', 'D4:4 r:2'],
  chords: [onA, onG, Dm, onA, Dm, onA, onG, onD], picking: [[0, 0, 0.9], [3, 1, 0.5], [5, 2, 0.45]], drums: 'D...s.',
}
/** Curonian Spit: a woven Baltic folk song in three over the dunes. */
const AMBER: Tune = {
  steps: 6, pace: 244, lead: 'bell', answer: 'reed', backing: 'nylon', loud: 0.8,
  melody: ['D5:2 F5:2 E5:2', 'D5:2 C5:2 A4:2', 'C5:2 D5:2 F5:2', 'E5:4 r:2', 'G5:2 F5:2 E5:2', 'D5:2 E5:2 C5:2', 'D5:2 C5:2 A4:2', 'D5:4 r:2'],
  chords: [Dm, onC, F, onA, Gm, Dm, onC, Dm], picking: WALTZ, drums: 's..s..',
}
/** Kakheti Vineyards: polyphonic voices rising and falling in six over wine cellars. */
const POLYPHONY: Tune = {
  steps: 6, pace: 228, lead: 'reed', answer: 'reed', backing: 'nylon', loud: 0.82, thirds: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
  melody: ['E5:2 G5:2 F5:2', 'E5:2 D5:2 C5:2', 'D5:2 E5:2 G5:2', 'E5:4 r:2', 'A5:2 G5:2 F5:2', 'E5:2 D5:2 E5:2', 'D5:2 C5:2 B4:2', 'A4:4 r:2'],
  chords: [Am, onG, Dm, Am, F, Am, onG, Am], picking: WALTZ, drums: 'D.s.s.',
}
/** Gauja Valley: a gentle kokle harp melody by a woodland river. */
const KOKLE: Tune = {
  steps: 8, pace: 242, lead: 'bell', answer: 'nylon', backing: 'nylon', loud: 0.8,
  melody: ['G4:2 B4:2 D5:2 B4:2', 'C5:2 A4:2 B4:4', 'D5:2 E5:2 D5:2 B4:2', 'A4:4 r:4', 'G5:2 E5:2 D5:2 B4:2', 'C5:2 B4:2 A4:4', 'B4:2 A4:2 G4:2 F#4:2', 'G4:6 r:2'],
  chords: [G, Am, G, D7, C, Am, D7, G], picking: PLUCKED, drums: 's...s...',
}
/** Gozo Bay: a sunlit Mediterranean guitar tune by the limestone harbor. */
const GHANA: Tune = {
  steps: 8, pace: 296, lead: 'nylon', answer: 'oud', backing: 'nylon', loud: 0.82,
  melody: ['E5:2 F5:1 E5:1 D5:2 C5:2', 'B4:2 C5:1 D5:1 E5:4', 'A5:2 G5:1 F5:1 E5:2 D5:2', 'C5:4 B4:2 r:2', 'G5:2 F5:1 E5:1 D5:2 C5:2', 'D5:2 E5:1 F5:1 E5:4', 'D5:1 C5:1 B4:2 C5:2 B4:2', 'A4:6 r:2'],
  chords: [Am, E, Dm, E, C, Dm, E, Am], picking: PLUCKED, drums: 'D.s.T.s.',
}
/** Westfjords Cove: a brisk northern fjord ballad with open fifths and clear bells. */
const WESTFJORDS: Tune = {
  steps: 6, pace: 256, lead: 'bell', answer: 'reed', backing: 'nylon', loud: 0.8,
  melody: ['E5:2 G5:2 F#5:2', 'E5:2 D5:2 B4:2', 'D5:2 E5:2 G5:2', 'F#5:4 r:2', 'B5:2 A5:2 G5:2', 'F#5:2 E5:2 D5:2', 'E5:2 D5:2 B4:2', 'E5:4 r:2'],
  chords: [onE, onG, onD, Bm, Em, onD, onG, onE], picking: WALTZ, drums: 'D..s..',
}

/** By the place that each was written for. */
export const TUNES_FARTHER: Readonly<Record<string, Tune>> = {
  'tuscany-hills': RIDGE, 'kyoto-lanes': LANES, 'busan-cove': OARS, 'hong-kong-harbor': FERRIES, 'aegean-island': ISLANDERS, 'kerala-backwaters': LONGBOAT, 'chiang-mai-old-town': MOAT,
  'cappadocia-terrace': SUNSTONE, 'hoi-an-lanterns': PAPER, 'carpathian-meadow': SHEPHERDS, 'masurian-lakes': LAKES, 'bohemian-paradise': INN, 'tatra-foothills': FOOTHILLS, 'dalmatian-coast': QUAY,
  'zagorje-hills': VINES, 'sumadija-orchards': PLUMS, 'pliva-watermills': MILLS, 'kinderdijk-polder': ORGAN, 'siljan-shore': FIDDLER, 'hardanger-fjord': FJORD, 'skagen-dunes': DUNES, 'danube-delta': REEDS, 'costa-brava-cove': RING,
  'rias-baixas': MILLER, 'balaton-uplands': UPLANDS, 'saimaa-shore': KANTELE, 'saaremaa-island': JUNIPER, 'rose-valley': ROSES, 'ohrid-lakeside': PROMENADE, 'braslaw-lakes': CRADLE,
  'konkan-hills': MONSOON, 'melaka-straits': JOGET, 'shiraz-gardens': CYPRESS, 'taal-shores': HARANA, 'pokhara-lakeside': HIMALAYA, 'lamu-harbor': DHOW, 'alatau-foothills': STEPPE,
  'sevan-shore': DUDUK, 'curonian-spit': AMBER, 'kakheti-vineyards': POLYPHONY, 'gauja-valley': KOKLE, 'gozo-bay': GHANA, 'westfjords-cove': WESTFJORDS,
}
