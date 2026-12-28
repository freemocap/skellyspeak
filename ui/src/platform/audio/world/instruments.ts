import { ring } from './grains'

/** The village's instruments, worked out sample by sample: nothing is recorded, nothing is
 * downloaded, and every platform hears the same. Each note of a range is made once and
 * played a little faster or slower for the pitches around it. */

export type Instrument = 'nylon' | 'oud' | 'marimba' | 'bass' | 'reed' | 'bell'
export type Drum = 'dum' | 'tek' | 'shake' | 'clap'

/** The same noise every time, so a sound made twice is one sound. */
export function noise(seed: number): () => number {
  let state = seed | 0 || 1
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 0x80000000 - 1 }
}

function levelled(samples: Float32Array<ArrayBuffer>, peak: number): Float32Array<ArrayBuffer> {
  let most = 0
  for (const sample of samples) most = Math.max(most, Math.abs(sample))
  if (most > 0) for (let index = 0; index < samples.length; index += 1) samples[index] *= peak / most
  // Nothing ends in a click.
  const tail = Math.min(samples.length, 1200)
  for (let index = 0; index < tail; index += 1) samples[samples.length - 1 - index] *= index / tail
  return samples
}

/** A string, after Karplus and Strong: a burst of noise runs round a loop as long as one
 * wave and loses its sharpness with every turn. `ring` is how long it takes to die away. */
function string(rate: number, frequency: number, { seconds, ring, soft, at, seed }: { seconds: number; ring: number; soft: number; at: number; seed: number }): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * seconds))
  // Averaging two neighbours holds the wave up by half a sample; the rest of the way to the
  // exact pitch is an all-pass filter.
  const turn = rate / frequency - 0.5
  const length = Math.floor(turn - 0.1)
  const rest = turn - length
  const pass = (1 - rest) / (1 + rest)
  const keep = 0.001 ** (1 / (frequency * ring))
  const random = noise(seed)
  const burst = new Float32Array(length)
  let smooth = 0
  for (let index = 0; index < length; index += 1) { smooth += (random() - smooth) * (1 - soft); burst[index] = smooth }
  // Plucked at one place along it, which silences the waves that stand still there.
  const place = Math.max(1, Math.round(length * at))
  const loop = Float32Array.from(burst, (value, index) => value - 0.86 * burst[(index + length - place) % length])
  let [position, last, into, out] = [0, 0, 0, 0]
  for (let index = 0; index < samples.length; index += 1) {
    const now = loop[position]
    samples[index] = now
    const mellow = keep * 0.5 * (now + last)
    last = now
    out = pass * (mellow - out) + into
    into = mellow
    loop[position] = out
    position = (position + 1) % length
  }
  return samples
}

/** Resonance of a wooden body: some low notes come back stronger. */
function bodied(samples: Float32Array<ArrayBuffer>, rate: number, tones: readonly (readonly [number, number, number])[]): Float32Array<ArrayBuffer> {
  const dry = samples.slice()
  for (const [frequency, width, amount] of tones) {
    const reach = Math.exp((-Math.PI * width) / rate)
    const turn = 2 * reach * Math.cos((2 * Math.PI * frequency) / rate)
    let [one, two] = [0, 0]
    for (let index = 0; index < samples.length; index += 1) {
      const next = dry[index] * (1 - reach) + turn * one - reach * reach * two
      two = one; one = next
      samples[index] += next * amount
    }
  }
  return samples
}

function wave(rate: number, seconds: number, at: (time: number) => number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * seconds))
  for (let index = 0; index < samples.length; index += 1) samples[index] = at(index / rate)
  return samples
}
const TURN = Math.PI * 2

/** Something that is struck: its overtones, each with how high it is beside the note, how loud, and how many seconds it
 * takes to fade to a third. `rise` is how long it takes to be there. */
function struck(rate: number, frequency: number, { seconds, rise, tones }: { seconds: number; rise: number; tones: readonly (readonly [number, number, number])[] }): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * seconds))
  for (const [up, loud, fades] of tones) ring(samples, rate, { at: 0, tone: frequency * up, fades, loud })
  for (let index = 0; index < rise * rate; index += 1) samples[index] *= index / (rise * rate)
  return samples
}

const MAKERS: Record<Instrument, (rate: number, frequency: number) => Float32Array<ArrayBuffer>> = {
  nylon: (rate, frequency) => levelled(bodied(string(rate, frequency, { seconds: 2.4, ring: 2.6, soft: 0.62, at: 0.21, seed: 91 }), rate, [[104, 60, 5], [212, 70, 3], [430, 130, 1.4]]), 0.8),
  // An oud's strings come in pairs that are never quite the same.
  oud: (rate, frequency) => {
    const [one, two] = [1.0017, 0.9984].map((away, index) => string(rate, frequency * away, { seconds: 1.9, ring: 1.5, soft: 0.5, at: 0.13, seed: 17 + index * 40 }))
    for (let index = 0; index < one.length; index += 1) one[index] += two[index] * 0.86
    return levelled(bodied(one, rate, [[92, 50, 5], [175, 60, 4], [330, 110, 2]]), 0.8)
  },
  marimba: (rate, frequency) => {
    const samples = struck(rate, frequency, { seconds: 1.3, rise: 1 / 900, tones: [[1, 1, 0.34], [3.93, 0.3, 0.07], [9.4, 0.1, 0.02]] })
    // The knock of the mallet.
    const random = noise(5)
    for (let index = 0; index < rate * 0.05; index += 1) samples[index] += random() * 0.05 * Math.exp(-index / (0.006 * rate)) * Math.min(1, (index * 900) / rate)
    return levelled(samples, 0.8)
  },
  bass: (rate, frequency) => levelled(struck(rate, frequency, { seconds: 1.5, rise: 1 / 220, tones: [[1, 1, 0.52], [2, 0.32, 0.1444], [3, 0.1, 0.0839]] }), 0.85),
  // Breath over the edge of a reed flute: the note, and a little air around it, most of it as the note begins. The air is
  // as dark as the note. Bright, it would hiss for as long as somebody plays.
  reed: (rate, frequency) => {
    const random = noise(33)
    const samples = new Float32Array(Math.floor(rate * 2.6))
    // Both the note and its trembling turn a little further with every sample, which takes no sine.
    const turn = (TURN * frequency) / rate
    const [ahead, aside, sways, swaysBy] = [Math.cos(turn), Math.sin(turn), Math.cos((TURN * 4.8) / rate), Math.sin((TURN * 4.8) / rate)]
    const fading = Math.exp(-1 / (0.05 * rate))
    let [once, across, up, over, air, breath, onset] = [0, 1, 0, 1, 0, 0, 1.6]
    for (let index = 0; index < samples.length; index += 1) {
      const time = index / rate
      const bend = turn * 0.0045 * Math.min(1, time * 1.6) * up
      const [sine, cosine] = [once * ahead + across * aside, across * ahead - once * aside]
      once = sine * (1 - (bend * bend) / 2) + cosine * bend
      across = cosine * (1 - (bend * bend) / 2) - sine * bend
      const higher = up * sways + over * swaysBy
      over = over * sways - up * swaysBy
      up = higher
      air += (random() - air) * 0.09
      breath += (air - breath) * 0.09
      const swell = Math.min(1, time / 0.13) * Math.min(1, (2.6 - time) / 0.5)
      // The note, and its two overtones worked out from it.
      samples[index] = swell * (once + 0.26 * 2 * once * across + 0.12 * once * (3 - 4 * once * once) + breath * (0.2 + onset))
      onset *= fading
    }
    return levelled(samples, 0.7)
  },
  bell: (rate, frequency) => levelled(struck(rate, frequency, { seconds: 2.4, rise: 1 / 700, tones: [[1, 1, 0.8], [2.76, 0.24, 0.3], [5.4, 0.12, 0.12]] }), 0.7),
}

const DRUMS: Record<Drum, (rate: number) => Float32Array<ArrayBuffer>> = {
  dum: rate => { let phase = 0; return levelled(wave(rate, 0.5, time => { phase += (TURN * (72 + 74 * Math.exp(-time / 0.035))) / rate; return Math.sin(phase) * Math.exp(-time / 0.13) }), 0.9) },
  tek: rate => { const random = noise(8); let low = 0; return levelled(wave(rate, 0.16, time => { const hiss = random(); low += (hiss - low) * 0.3; return (hiss - low) * Math.exp(-time / 0.022) + 0.5 * Math.sin(TURN * 640 * time) * Math.exp(-time / 0.018) }), 0.7) },
  shake: rate => { const random = noise(12); let low = 0; return levelled(wave(rate, 0.12, time => { const hiss = random(); low += (hiss - low) * 0.55; return (hiss - low) * Math.min(1, time / 0.012) * Math.exp(-time / 0.026) }), 0.5) },
  clap: rate => { const random = noise(21); let [low, band] = [0, 0]; return levelled(wave(rate, 0.22, time => { const hiss = random(); low += (hiss - low) * 0.34; band += (low - band) * 0.09; return (low - band) * (Math.exp(-time / 0.004) + Math.exp(-((time - 0.011) ** 2) / 0.00001) + 0.7 * Math.exp(-Math.max(0, time - 0.02) / 0.034)) }), 0.7) },
}

const APART = 3
export const frequencyOf = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12)

/** Every sound that has been asked for so far, in one context. `pitch` counts semitones as
 * MIDI does and may lie between two of them. */
export function createInstruments(context: BaseAudioContext) {
  const made = new Map<string, AudioBuffer>()
  const asked = new Set<string>()
  const keep = (key: string, make: () => Float32Array<ArrayBuffer>): AudioBuffer => {
    asked.add(key)
    const known = made.get(key)
    if (known) return known
    const samples = make()
    const buffer = context.createBuffer(1, samples.length, context.sampleRate)
    buffer.copyToChannel(samples, 0)
    made.set(key, buffer)
    return buffer
  }
  return {
    note(instrument: Instrument, pitch: number): { buffer: AudioBuffer; rate: number } {
      const root = Math.round(pitch / APART) * APART
      return { buffer: keep(`${instrument}${root}`, () => MAKERS[instrument](context.sampleRate, frequencyOf(root))), rate: 2 ** ((pitch - root) / 12) }
    },
    drum: (drum: Drum): AudioBuffer => keep(drum, () => DRUMS[drum](context.sampleRate)),
    /** Plain noise to filter: a gust, a wave, a door. */
    hiss: (): AudioBuffer => keep('hiss', () => { const samples = new Float32Array(Math.floor(context.sampleRate * 4)), random = noise(3); for (let index = 0; index < samples.length; index += 1) samples[index] = random(); return samples }),
    keep,
    /** Lets go of what nobody has asked for since the last time. It is worked out again if somebody does. */
    tidy(): void {
      for (const key of made.keys()) if (!asked.has(key)) made.delete(key)
      asked.clear()
    },
    /** How much memory all of them take. */
    bytes: (): number => { let sum = 0; for (const { length } of made.values()) sum += length * Float32Array.BYTES_PER_ELEMENT; return sum },
  }
}
export type Instruments = ReturnType<typeof createInstruments>
