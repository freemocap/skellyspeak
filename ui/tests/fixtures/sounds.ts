import type { AudioInspection, InspectionWord, SpeechAudio } from '../../src/generated/contracts'

/** Voices for tests and previews: somebody saying a line, near enough for whoever looks at the timing or at the picture of it. */

const RATE = 16_000
interface Said { text: string; characters: string[]; starts: number[]; ends: number[]; seconds: number }
/** What was said in each of the sounds that were made here. */
const known = new Map<string, Said>()

/** How long each sign of a text takes. `slow` is how much longer than usual, and differs a little from word to word where
 * somebody is not sure. */
function timing(text: string, slow: (word: number) => number): Said {
  const characters = [...text], starts: number[] = [], ends: number[] = []
  let [at, word] = [0.08, 0]
  for (const sign of characters) {
    starts.push(at)
    if (/\s/u.test(sign)) word += 1
    at += slow(word) * (/\p{L}/u.test(sign) ? 0.075 : /\p{M}/u.test(sign) ? 0 : 0.05)
    ends.push(at)
  }
  return { text, characters, starts, ends, seconds: at + 0.12 }
}

/** A hum for every letter, and quiet between words. */
function sound({ characters, starts, ends, seconds }: Said): string {
  const count = Math.ceil(seconds * RATE), made = new DataView(new ArrayBuffer(44 + count * 2))
  const write = (offset: number, chunk: string) => [...chunk].forEach((letter, nth) => made.setUint8(offset + nth, letter.charCodeAt(0)))
  write(0, 'RIFF'); made.setUint32(4, 36 + count * 2, true); write(8, 'WAVEfmt '); made.setUint32(16, 16, true); made.setUint16(20, 1, true); made.setUint16(22, 1, true)
  made.setUint32(24, RATE, true); made.setUint32(28, RATE * 2, true); made.setUint16(32, 2, true); made.setUint16(34, 16, true); write(36, 'data'); made.setUint32(40, count * 2, true)
  characters.forEach((sign, nth) => {
    if (!/\p{L}/u.test(sign)) return
    const pitch = 150 + (sign.charCodeAt(0) % 9) * 6
    for (let sample = Math.floor(starts[nth] * RATE); sample < ends[nth] * RATE; sample += 1) {
      const time = sample / RATE, swell = Math.sin(((time - starts[nth]) / (ends[nth] - starts[nth])) * Math.PI)
      made.setInt16(44 + sample * 2, 5200 * swell * (Math.sin(time * pitch * 6.283) + Math.sin(time * pitch * 18.85) / 3), true)
    }
  })
  const bytes = new Uint8Array(made.buffer)
  let raw = ''
  for (let from = 0; from < bytes.length; from += 8192) raw += String.fromCharCode(...bytes.subarray(from, from + 8192))
  return btoa(raw)
}

export function humOf(text: string, slow: (word: number) => number = () => 1): SpeechAudio {
  const said = timing(text, slow), audioBase64 = sound(said)
  known.set(audioBase64, said)
  return { audioBase64, alignment: { sourceText: text, original: { characters: said.characters, starts: said.starts, ends: said.ends }, normalized: null } }
}

/** What was said in a sound that was made here. */
export const saidIn = (audioBase64: string): string | null => known.get(audioBase64)?.text ?? null

const [BANDS, FRAME, LOW, HIGH] = [96, 0.01, -78, -18]
/** Where in the picture a letter is bright: low and in stripes for one that is sung, high and gray for one that hisses. */
function shape(sign: string, voice: number): (band: number) => number {
  const code = sign.normalize('NFD').codePointAt(0) ?? 0, sung = 'aeiouáéíóúاويىةعAEIOU'.includes(sign) || code % 5 < 2
  const tops = sung ? [8 + voice + code % 5, 20 + voice + code % 13, 44 + code % 17] : [58 + code % 23, 74 + code % 11]
  return band => Math.max(...tops.map((top, nth) => (sung ? 1 - nth * 0.22 : 0.55) * Math.exp(-(((band - top) / (sung ? 3.4 : 9)) ** 2)))) * (sung ? 0.72 + 0.28 * Math.cos(band * 1.25) : 0.8)
}

/** What the core would have measured of a sound that was made here. */
export function seenOf(audioBase64: string, itemId: string, voice = 0): AudioInspection {
  const said = known.get(audioBase64)
  if (!said) throw new Error('This sound was not made here.')
  const { characters, starts, ends, seconds, text } = said, frames = Math.floor(seconds / FRAME)
  const bins = Array.from({ length: frames }, (_, frame) => {
    const at = frame * FRAME, nth = characters.findIndex((_, sign) => at >= starts[sign] && at < ends[sign]), sign = characters[nth]
    if (!sign || !/\p{L}/u.test(sign)) return Array.from({ length: BANDS }, (_, band) => LOW + ((frame * 7 + band * 13) % 9))
    const swell = 0.55 + 0.45 * Math.sin(((at - starts[nth]) / (ends[nth] - starts[nth])) * Math.PI), bright = shape(sign, voice)
    return Array.from({ length: BANDS }, (_, band) => Math.min(HIGH, LOW + (HIGH - LOW) * bright(band) * swell + ((frame * 5 + band * 11) % 7)))
  })
  const words: InspectionWord[] = [...text.matchAll(/[\p{L}\p{M}]+/gu)].map((found, index) => {
    const from = [...text.slice(0, found.index)].length, to = from + [...found[0]].length - 1
    return { index, word: found[0], start: starts[from], end: ends[to], providerStart: starts[from], providerEnd: ends[to], clipped: false }
  })
  const regions = words.map(({ start, end }) => ({ start, end }))
  return {
    recordingId: itemId, owner: { kind: 'drillItem', id: itemId }, duration: seconds, sampleRate: RATE,
    waveform: { binSeconds: FRAME, min: bins.map(() => -0.4), max: bins.map(() => 0.4) },
    spectrogram: {
      frameSeconds: FRAME, frameStartSeconds: bins.map((_, frame) => frame * FRAME), windowSeconds: 0.025, fftSize: 1024,
      bands: Array.from({ length: BANDS }, (_, band) => { const hz = (place: number) => 700 * (10 ** ((78 + place * (2840 - 78) / BANDS) / 2595) - 1); return { lowHz: hz(band), centerHz: hz(band + 1), highHz: hz(band + 2) } }),
      minFrequencyHz: 50, maxFrequencyHz: 8000, measuredMaxFrequencyHz: 8000, melScale: 'htk', normalization: 'none', dbReference: 'full scale', dbMin: LOW, dbMax: HIGH, bins,
    },
    activity: { algorithm: 'stand-in', noiseFloorDbfs: -70, thresholdDbfs: -52, regions, pauses: regions.slice(1).flatMap(({ start }, nth) => start - regions[nth].end >= 0.25 ? [{ start: regions[nth].end, duration: start - regions[nth].end }] : []), limitations: [] },
    wordTiming: { status: words.length > 0 ? 'available' : 'unavailable', reason: null, words, unsupported: [] },
  }
}
