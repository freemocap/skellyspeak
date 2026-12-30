import { describe, expect, it } from 'vitest'
import { TAKES, drySound, type Dry } from './dry'

const RATE = 48_000
const ALL: Dry[] = [{ kind: 'knock', power: 1 }, { kind: 'pop', nth: 0 }, { kind: 'pop', nth: 10 }, { kind: 'tick' }, { kind: 'tok' }, { kind: 'munch' }, { kind: 'crack' }, { kind: 'plop' }]

/** For how many frames in a row it is louder than so much under its loudest one, in frames of 20 ms as the recorder has them. */
function longest(samples: Float32Array, under: number): number {
  const width = RATE / 50, loud: number[] = []
  for (let from = 0; from < samples.length + width * 3; from += width) {
    let power = 0
    for (let at = from; at < from + width; at += 1) power += (samples[at] ?? 0) ** 2
    loud.push(10 * Math.log10(power / width + 1e-12))
  }
  const most = Math.max(...loud)
  let [run, best] = [0, 0]
  for (const level of loud) { run = level > most - under ? run + 1 : 0; best = Math.max(best, run) }
  return best
}

describe('sounds for while the microphone is on', () => {
  it('are over before the recorder takes them for a voice, also right beside it', () => {
    // It takes six frames in a row for one. The microphone hears them so much louder than the room at most.
    for (const dry of ALL) for (let take = 0; take < TAKES; take += 1) expect(longest(drySound(dry, take, RATE), 45), dry.kind).toBeLessThan(6)
  })

  it('begin and end without a click, and are never louder than they may be', () => {
    for (const dry of ALL) {
      const samples = drySound(dry, 1, RATE), most = Math.max(...samples.map(Math.abs))
      expect(most).toBeCloseTo(1)
      expect(Math.abs(samples[0])).toBeLessThan(0.1)
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.02)
    }
  })

  it('go up step by step, and are the same whenever they are made again', () => {
    expect(drySound({ kind: 'pop', nth: 3 }, 0, RATE)).not.toEqual(drySound({ kind: 'pop', nth: 4 }, 0, RATE))
    expect(drySound({ kind: 'pop', nth: 40 }, 0, RATE)).toEqual(drySound({ kind: 'pop', nth: 10 }, 0, RATE))
    expect(drySound({ kind: 'munch' }, 2, RATE)).toEqual(drySound({ kind: 'munch' }, 2, RATE))
  })
})
