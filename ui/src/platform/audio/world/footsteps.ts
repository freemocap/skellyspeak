import { ring } from './grains'
import { noise, type Instruments } from './instruments'
import type { Sounding } from './sounding'

/** How it sounds to walk on something, worked out sample by sample. Hard ground rings for an instant where it is struck.
 * Loose ground gives way bit by bit, in many small pieces of which most are faint, as long as the foot comes down
 * [@nordahl2011footsteps]. And under all of it is the weight of somebody small. */

export const GROUNDS = ['grass', 'stone', 'sand', 'wood', 'snow', 'bramble'] as const
export type Ground = (typeof GROUNDS)[number]
/** Every ground was trodden on this often, so that no two steps in a row are the same one. */
export const TAKES = 6

/** How high something is in Hz, how many seconds it takes to fade to a third, and how loud it is beside the rest. */
type Part = readonly [tone: number, fades: number, loud: number]
/** What gives way: how many pieces of it, over how many seconds, how high the lowest and the highest are, and each. */
interface Loose { pieces: number; within: number; low: number; high: number; fades: number; loud: number }
interface Footing {
  weight: Part
  /** The sole that comes down: a dull pat, with nothing above this pitch. */
  sole: Part
  rings?: readonly Part[]
  gives?: readonly Loose[]
}

const FOOTINGS: Record<Ground, Footing> = {
  grass: { weight: [128, 0.026, 0.4], sole: [520, 0.018, 1], gives: [{ pieces: 36, within: 0.1, low: 700, high: 2600, fades: 0.0022, loud: 0.24 }] },
  stone: { weight: [165, 0.018, 0.4], sole: [900, 0.008, 0.9], rings: [[540, 0.012, 0.32], [1130, 0.007, 0.24], [1870, 0.004, 0.14]], gives: [{ pieces: 10, within: 0.07, low: 900, high: 2400, fades: 0.0015, loud: 0.12 }] },
  sand: { weight: [112, 0.028, 0.4], sole: [400, 0.024, 1], gives: [{ pieces: 80, within: 0.11, low: 420, high: 1700, fades: 0.0022, loud: 0.17 }] },
  // Planks with room under them.
  wood: { weight: [118, 0.026, 0.3], sole: [800, 0.006, 0.7], rings: [[182, 0.036, 0.5], [318, 0.028, 0.46], [507, 0.018, 0.34], [842, 0.01, 0.2]] },
  snow: { weight: [104, 0.03, 0.36], sole: [380, 0.028, 0.9], gives: [{ pieces: 120, within: 0.13, low: 480, high: 1250, fades: 0.0034, loud: 0.17 }] },
  // Leaves that are brushed aside, and dry stems of which one or another snaps.
  bramble: { weight: [126, 0.026, 0.4], sole: [480, 0.018, 0.9], gives: [{ pieces: 28, within: 0.12, low: 700, high: 2300, fades: 0.0024, loud: 0.2 }, { pieces: 4, within: 0.1, low: 620, high: 1450, fades: 0.006, loud: 0.42 }] },
}

const TURN = Math.PI * 2
const LONG_S = 0.17
/** Above this everything fades, as it does for whoever does not hold an ear to the ground. */
const DULL_HZ = 3200
/** Nothing begins with a jump. */
const ONSET_S = 0.0015
/** How much of a step there is to hear, squared and added up. */
const HEARD = 0.0006

/** One step, always the same one for the same `take`. */
export function footstep(rate: number, ground: Ground, take: number): Float32Array<ArrayBuffer> {
  const { weight, sole, rings = [], gives = [] } = FOOTINGS[ground]
  const random = noise(GROUNDS.indexOf(ground) * 1009 + take * 97 + 11)
  // The first ones out of it are hardly random yet.
  for (let skip = 0; skip < 20; skip += 1) random()
  const chance = () => (random() + 1) / 2
  const samples = new Float32Array(Math.floor(rate * LONG_S))
  const about = (value: number, by: number) => value * (1 + random() * by)

  const [low, sinks, heavy] = weight
  ring(samples, rate, { at: 0, tone: about(low, 0.07), fades: about(sinks, 0.12), loud: about(heavy, 0.12), climbs: -4 })
  for (const [tone, fades, loud] of rings) ring(samples, rate, { at: 0, tone: about(tone, 0.05), fades: about(fades, 0.15), loud: about(loud, 0.3) })
  for (const { pieces, within, low: from, high: to, fades, loud } of gives) for (let piece = 0; piece < pieces; piece += 1) {
    // Most give way as the weight comes on, and only a few of them loudly.
    ring(samples, rate, { at: 0.002 + within * ((chance() + chance()) / 2) ** 1.4, tone: from * (to / from) ** chance(), fades: about(fades, 0.4), loud: loud * chance() ** 2.5 * 2.6 })
  }

  const [dull, over, loud] = sole
  const [soft, blunt] = [dull, DULL_HZ].map(hertz => 1 - Math.exp((-TURN * hertz) / rate))
  // The duller noise is, the less of it is left.
  const pats = (loud * 1.4) / Math.sqrt(soft)
  let [once, pat, first, second] = [0, 0, 0, 0]
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / rate
    once += (random() - once) * soft
    pat += (once - pat) * soft
    const begun = Math.min(1, time / ONSET_S)
    first += (samples[index] + pat * pats * begun * Math.exp(-time / over) - first) * blunt
    second += (first - second) * blunt
    samples[index] = second
  }
  return evened(samples, rate)
}

/** Makes every step as loud as the others, to an ear that hears little of what is low when it is quiet. */
function evened(samples: Float32Array<ArrayBuffer>, rate: number): Float32Array<ArrayBuffer> {
  const follows = 1 - Math.exp((-TURN * 350) / rate)
  let [low, heard, most] = [0, 0, 0]
  for (const sample of samples) { low += (sample - low) * follows; heard += (sample - low) ** 2; most = Math.max(most, Math.abs(sample)) }
  const louder = Math.min(Math.sqrt((HEARD * rate) / heard), 0.95 / most)
  const tail = Math.floor(rate * 0.02)
  for (let index = 0; index < samples.length; index += 1) samples[index] *= louder * Math.min(1, (samples.length - 1 - index) / tail)
  return samples
}

/** How loud a step is beside everything else that somebody does. */
const LOUD = 0.3
/** The feet of a skeleton are quicker than what they do sounds like: no more of it is heard than of somebody who runs. */
const APART_S = 0.25

/** Lets steps be heard, left and right in turn. */
export function createFootsteps(context: BaseAudioContext, out: AudioNode, instruments: Instruments, sounding: Sounding): (ground: Ground, at: number) => void {
  let [last, before, right] = [-Infinity, 0, false]
  return (ground, at) => {
    if (at - last < APART_S) return
    last = at
    // Any one but the last one again.
    before = (before + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES
    right = !right
    const take = before
    const source = context.createBufferSource()
    source.buffer = instruments.keep(`step ${ground} ${take}`, () => footstep(context.sampleRate, ground, take))
    source.playbackRate.value = (right ? 0.98 : 1.02) * (0.95 + Math.random() * 0.1)
    const gain = context.createGain()
    gain.gain.value = LOUD * (0.8 + Math.random() * 0.4)
    const side = 'createStereoPanner' in context ? context.createStereoPanner() : null
    if (side) { side.pan.value = right ? 0.1 : -0.1; source.connect(gain).connect(side).connect(out) } else source.connect(gain).connect(out)
    sounding.play(source, at, { done: () => { gain.disconnect(); side?.disconnect() } })
  }
}
