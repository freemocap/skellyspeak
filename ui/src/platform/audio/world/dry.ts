import { ring } from './grains'
import { noise } from './instruments'

/** Sounds for while the microphone is on. Whatever is played then is recorded as well, so each of these is over before the recorder
 * would take it for a voice, which is after a tenth of a second (native/src/speech/recording/segmentation.rs), and what is made of
 * several knocks is quiet between them. */
export type Dry =
  /** A fist on the bag. */
  | { kind: 'knock'; power: number }
  /** A bubble that bursts, the `nth` in a row a step higher than the one before. */
  | { kind: 'pop'; nth: number }
  | { kind: 'tick' | 'tok' | 'munch' | 'crack' | 'plop' }

/** So long it is quiet between two of them, in seconds. Right after one another they would be as long as a voice. */
export const APART_S = 0.12

/** A scale on which everything goes together, in half steps from the lowest. */
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] as const
const LOWEST = 587

/** Many small pieces that give way within so many seconds. */
function crumbs(samples: Float32Array, rate: number, { at, many, within, low, high, fades, loud, seed }: { at: number; many: number; within: number; low: number; high: number; fades: number; loud: number; seed: number }): void {
  const random = noise(seed), chance = () => (random() + 1) / 2
  for (let nth = 0; nth < many; nth += 1) ring(samples, rate, { at: at + within * chance(), tone: low * (high / low) ** chance(), fades: fades * (0.6 + chance() * 0.8), loud: loud * (0.3 + chance() * 0.7) })
}

const seconds: Record<Dry['kind'], number> = { knock: 0.1, pop: 0.1, tick: 0.05, tok: 0.08, munch: 0.3, crack: 0.09, plop: 0.1 }
/** So many variants there are of each, so that it is never the same twice in a row. */
export const TAKES = 4
/** The sound itself, as loud as 1 at most. */
export function drySound(dry: Dry, take: number, rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * seconds[dry.kind])), seed = 71 + take * 13, bit = 1 + (take - 1.5) * 0.03
  switch (dry.kind) {
    case 'knock':
      ring(samples, rate, { at: 0, tone: 96 * bit, fades: 0.012, loud: 1, climbs: -4 })
      ring(samples, rate, { at: 0, tone: 212 * bit, fades: 0.008, loud: 0.6, climbs: -5 })
      crumbs(samples, rate, { at: 0, many: 34, within: 0.009, low: 320, high: 2200, fades: 0.003, loud: 0.22, seed })
      break
    case 'pop': {
      const tone = LOWEST * 2 ** (STEPS[Math.min(Math.max(0, dry.nth), STEPS.length - 1)] / 12)
      ring(samples, rate, { at: 0, tone: tone * 0.8, fades: 0.011, loud: 1, climbs: 9 })
      ring(samples, rate, { at: 0.006, tone: tone * 2, fades: 0.007, loud: 0.3 })
      break
    }
    case 'tick': ring(samples, rate, { at: 0, tone: 1250 * bit, fades: 0.004, loud: 1 }); ring(samples, rate, { at: 0, tone: 2700 * bit, fades: 0.0022, loud: 0.35 }); break
    case 'tok': ring(samples, rate, { at: 0, tone: 540 * bit, fades: 0.009, loud: 1 }); ring(samples, rate, { at: 0, tone: 1390 * bit, fades: 0.0045, loud: 0.45 }); break
    case 'munch': for (const [nth, at] of [0, 0.105, 0.21].entries()) crumbs(samples, rate, { at, many: 20, within: 0.013, low: 480, high: 2600, fades: 0.0026, loud: 0.5, seed: seed + nth }); break
    case 'crack': crumbs(samples, rate, { at: 0, many: 11, within: 0.042, low: 1700, high: 3900, fades: 0.0021, loud: 0.8, seed }); break
    case 'plop': ring(samples, rate, { at: 0, tone: 430 * bit, fades: 0.011, loud: 1, climbs: 16 }); break
  }
  let most = 0
  for (const sample of samples) most = Math.max(most, Math.abs(sample))
  for (let nth = 0; nth < samples.length; nth += 1) samples[nth] /= most || 1
  return samples
}
/** How loud each of them is among the others. */
export const LOUD: Record<Dry['kind'], number> = { knock: 0.75, pop: 0.42, tick: 0.2, tok: 0.4, munch: 0.34, crack: 0.26, plop: 0.4 }
