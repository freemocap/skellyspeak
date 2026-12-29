import { expect, it } from 'vitest'
import { pcmText } from './pcm-text'

const read = (text: string) => {
  const bytes = Uint8Array.from(atob(text), char => char.charCodeAt(0)), view = new DataView(bytes.buffer)
  return Array.from({ length: bytes.length / 2 }, (_, nth) => view.getInt16(nth * 2, true))
}

it('writes sixteen bits for every sample, the low ones first, and nothing beyond them', () => {
  expect(read(pcmText(new Float32Array([-1, -0.5, 0, 0.25, 1, 2, -2])))).toEqual([-32768, -16384, 0, 8192, 32767, 32767, -32768])
  expect(pcmText(new Float32Array())).toBe('')
})

it('takes more at once than a call has room for', () => {
  const samples = Float32Array.from({ length: 8192 }, (_, nth) => nth / 8192)
  expect(read(pcmText(samples))).toEqual(Array.from(samples, sample => Math.round(sample * 32767)))
})
