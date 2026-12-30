/** Several recordings as one. Voices come as plain waves of one channel, from different services at different rates. */

interface Wave { rate: number; samples: Float32Array }

function waveOf(base64: string): Wave {
  const bytes = Uint8Array.from(atob(base64), sign => sign.charCodeAt(0)), view = new DataView(bytes.buffer)
  const name = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (name(0) !== 'RIFF' || name(8) !== 'WAVE') throw new Error('This is no wave.')
  let [channels, rate, bits] = [1, 0, 16]
  for (let at = 12; at + 8 <= bytes.length;) {
    const [kind, length] = [name(at), view.getUint32(at + 4, true)], from = at + 8
    if (kind === 'fmt ') { channels = view.getUint16(from + 2, true); rate = view.getUint32(from + 4, true); bits = view.getUint16(from + 14, true) }
    if (kind === 'data') {
      if (bits !== 16 || rate === 0) throw new Error('This wave is written in another way.')
      const count = Math.floor(Math.min(length, bytes.length - from) / 2 / channels), samples = new Float32Array(count)
      for (let nth = 0; nth < count; nth += 1) samples[nth] = view.getInt16(from + nth * 2 * channels, true) / 32768
      return { rate, samples }
    }
    at = from + length + (length % 2)
  }
  throw new Error('This wave is empty.')
}

/** The same sound with so many samples to the second. */
function at(rate: number, { rate: own, samples }: Wave): Float32Array {
  if (own === rate) return samples
  const made = new Float32Array(Math.round(samples.length * rate / own))
  for (let nth = 0; nth < made.length; nth += 1) { const place = nth * own / rate, before = Math.floor(place); made[nth] = (samples[before] ?? 0) * (1 - place + before) + (samples[before + 1] ?? samples[before] ?? 0) * (place - before) }
  return made
}

/** So much quieter than its loudest sound is the quiet before and after a voice, and so much of it stays, in seconds. */
const [QUIET, STAYS] = [0.02, 0.03]
/** A recording without the quiet before and after it. */
function tight(samples: Float32Array, rate: number): Float32Array {
  const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0), heard = (sample: number) => Math.abs(sample) > loudest * QUIET
  const first = samples.findIndex(heard)
  let last = samples.length - 1
  while (last > first && !heard(samples[last])) last -= 1
  return first < 0 ? samples : samples.subarray(Math.max(0, first - Math.round(STAYS * rate)), last + 1 + Math.round(STAYS * rate))
}

/** Several of them close after one another, as somebody calls something out, and when each of them begins, in seconds. */
export function called(recordings: readonly string[], pause: number): { audioBase64: string; starts: number[] } {
  const waves = recordings.map(waveOf), rate = Math.max(...waves.map(wave => wave.rate)), quiet = new Float32Array(Math.round(pause * rate)), starts: number[] = []
  let length = 0
  const parts = waves.flatMap((wave, nth) => {
    const part = tight(at(rate, wave), rate), last = nth === waves.length - 1
    starts.push(length / rate)
    length += part.length + (last ? 0 : quiet.length)
    return last ? [part] : [part, quiet]
  })
  return { audioBase64: written(parts, rate), starts }
}

export function joined(recordings: readonly string[]): string {
  const waves = recordings.map(waveOf), rate = Math.max(...waves.map(wave => wave.rate))
  return written(waves.map(wave => at(rate, wave)), rate)
}

function written(parts: readonly Float32Array[], rate: number): string {
  const count = parts.reduce((sum, { length }) => sum + length, 0), bytes = new Uint8Array(44 + count * 2), view = new DataView(bytes.buffer)
  const write = (offset: number, text: string) => [...text].forEach((sign, nth) => { bytes[offset + nth] = sign.charCodeAt(0) })
  write(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); write(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, count * 2, true)
  let offset = 44
  for (const part of parts) for (const sample of part) { view.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), true); offset += 2 }
  let raw = ''
  for (let from = 0; from < bytes.length; from += 8192) raw += String.fromCharCode(...bytes.subarray(from, from + 8192))
  return btoa(raw)
}
