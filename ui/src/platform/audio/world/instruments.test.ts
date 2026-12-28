import { expect, it } from 'vitest'
import { RATE, above, power } from '../../../../tests/fixtures/waves'
import { createInstruments, type Instrument } from './instruments'

/** As much of an audio context as it takes to work a sound out. */
const context = { sampleRate: RATE, createBuffer: (_: number, length: number) => { const samples = new Float32Array(length); return { samples, copyToChannel: (from: Float32Array) => samples.set(from) } } } as unknown as BaseAudioContext

it.each<Instrument>(['nylon', 'oud', 'marimba', 'bass', 'reed', 'bell'])('has %s hold a note without a hiss', instrument => {
  const { buffer } = createInstruments(context).note(instrument, 72)
  // Faded in and out, or cutting it off would be heard as well.
  const held = (buffer as unknown as { samples: Float32Array }).samples.slice(0.12 * RATE, 0.6 * RATE).map((wave, index, { length }) => wave * Math.sin((Math.PI * index) / length) ** 2)
  expect(power(held)).toBeGreaterThan(0)
  expect(power(above(held, 5500)) / power(held)).toBeLessThan(0.00003)
})
