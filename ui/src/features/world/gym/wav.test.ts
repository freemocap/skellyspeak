import { expect, it } from 'vitest'
import { called, joined } from './wav'

function wave(rate: number, samples: readonly number[]): string {
  const bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer)
  const write = (at: number, text: string) => [...text].forEach((sign, nth) => { bytes[at + nth] = sign.charCodeAt(0) })
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, nth) => view.setInt16(44 + nth * 2, sample, true))
  return btoa(String.fromCharCode(...bytes))
}
const read = (base64: string) => { const bytes = Uint8Array.from(atob(base64), sign => sign.charCodeAt(0)), view = new DataView(bytes.buffer); return { rate: view.getUint32(24, true), samples: Array.from({ length: view.getUint32(40, true) / 2 }, (_, nth) => view.getInt16(44 + nth * 2, true)) } }

it('puts recordings one after the other', () => {
  expect(read(joined([wave(16_000, [100, 200]), wave(16_000, [-300])]))).toEqual({ rate: 16_000, samples: [100, 200, -300] })
})

it('brings a slower one to the rate of the others, and keeps how long it is', () => {
  const { rate, samples } = read(joined([wave(24_000, [0, 0, 0]), wave(12_000, [100, 300])]))
  expect(rate).toBe(24_000)
  expect(samples).toEqual([0, 0, 0, 100, 200, 300, 300])
})

it('takes nothing that is no wave', () => { expect(() => joined([btoa('something else entirely, and long enough')])).toThrow() })

it('calls several out close after one another, without the quiet around each of them, and knows when each begins', () => {
  const quiet = Array.from({ length: 4000 }, () => 0), voice = Array.from({ length: 1600 }, (_, nth) => nth % 2 ? 9000 : -9000)
  const { audioBase64, starts } = called([wave(16_000, [...quiet, ...voice, ...quiet]), wave(16_000, [...voice, ...quiet])], 0.1), { samples } = read(audioBase64)
  // A little of the quiet stays on both sides: a voice of a tenth of a second, and a pause as long.
  expect(starts).toEqual([0, 0.26])
  expect(samples).toHaveLength(480 + 1600 + 480 + 1600 + 1600 + 480)
})
