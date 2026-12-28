import { ring } from './grains'
import { noise, type Instruments } from './instruments'
import type { Sounding } from './sounding'

/** What can be heard outdoors, from nothing (0) to close by (1). */
export interface Surroundings {
  /** Gusts, far apart. */
  wind: number
  /** A river, or a fountain. */
  water: number
  /** Waves on a shore. */
  sea: number
  crickets: number
  /** What sings by day: small birds, or doves on the roofs. */
  birds: 'song' | 'doves' | null
}
export const SILENCE: Surroundings = { wind: 0, water: 0, sea: 0, crickets: 0, birds: null }

type Kind = 'wind' | 'water' | 'sea' | 'crickets'
/** How loud each is at the most. All of it lies well below the music, for whoever listens for it. */
const FULL: Record<Kind, number> = { wind: 0.3, water: 0.1, sea: 0.3, crickets: 0.05 }

/** What comes and goes, and for how many seconds it is quiet in between: at least, and at most as many more. Noise that
 * never stops is static, whatever it is meant to be. */
type Passing = Exclude<Kind, 'water'> | 'song' | 'doves'
const QUIET: Record<Passing, readonly [number, number]> = { wind: [10, 14], sea: [5, 6], crickets: [1.6, 5], song: [3, 6], doves: [6, 11] }

export interface Outdoors {
  /** From a moment on, by a clock that also runs while nothing is played, as all moments here are. */
  set: (next: Surroundings, now: number) => void
  /** When something is to be heard next. */
  due: () => number
  /** Lets birds sing and gusts pass that are due. */
  tend: (now: number) => void
}

const FADE_STOP_MS = 2200
const BROOK_S = 9
/** Where the crickets of the village sit, how high each one is beside the first, and how near. */
const CRICKETS = [[-0.6, 1, 1], [0.7, 1.09, 0.6], [0.15, 0.93, 0.35]] as const

/** Running water is drops: each closes a bubble of air, which rings the higher the smaller it is, and gets a little
 * higher as it rises [@vandendoel2005liquid]. Its end runs into its beginning. */
function brook(rate: number): Float32Array<ArrayBuffer> {
  const random = noise(41)
  const chance = () => (random() + 1) / 2
  const length = Math.floor(rate * BROOK_S)
  const samples = new Float32Array(length + Math.floor(rate * 0.3))
  for (let drop = 0; drop < BROOK_S * 70; drop += 1) {
    const at = chance() * BROOK_S
    const [radius, flow] = [0.0021 + 0.0044 * chance() ** 1.6, 0.75 + 0.25 * Math.sin((Math.PI * 4 * at) / BROOK_S)]
    const tone = 3 / radius
    const dies = 0.043 * tone + 0.0014 * tone ** 1.5
    ring(samples, rate, { at, tone, fades: 1 / dies, climbs: 0.1 * dies, loud: (radius / 0.0065) ** 1.2 * chance() ** 2.4 * flow })
  }
  for (let index = length; index < samples.length; index += 1) samples[index - length] += samples[index]
  return samples.slice(0, length)
}

/** One chirp: three scrapes of a wing. */
function chirp(rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * 0.17))
  const long = Math.floor(0.034 * rate)
  for (let scrape = 0; scrape < 3; scrape += 1) {
    const start = Math.floor(scrape * 0.052 * rate)
    for (let index = 0; index < long; index += 1) samples[start + index] = Math.sin((Math.PI * 2 * 3050 * index) / rate) * Math.sin((Math.PI * index) / long) ** 2 * (0.7 + scrape * 0.15)
  }
  return samples
}

/** Wind, water and what lives there. Everything is noise and simple tones, shaped. */
export function createOutdoors(context: AudioContext, out: AudioNode, instruments: Instruments, sounding: Sounding): Outdoors {
  const level = (): GainNode => { const gain = context.createGain(); gain.gain.value = 0; gain.connect(out); return gain }
  const levels: Record<Kind, GainNode> = { wind: level(), water: level(), sea: level(), crickets: level() }
  /** When each is to be heard next, for as long as it is around. */
  const due = new Map<Passing, number>()

  // --- What runs without end ---
  let stopRunning: (() => void) | null = null
  let stopping: ReturnType<typeof setTimeout> | null = null
  function run(): void {
    if (stopping !== null) { clearTimeout(stopping); stopping = null }
    if (stopRunning) return
    const source = context.createBufferSource()
    source.buffer = instruments.keep('brook', () => brook(context.sampleRate)); source.loop = true
    source.connect(levels.water)
    sounding.play(source, context.currentTime, { from: Math.random() * BROOK_S, done: () => source.disconnect() })
    stopRunning = () => source.stop()
  }
  function runDry(): void {
    if (!stopRunning || stopping !== null) return
    stopping = setTimeout(() => { stopping = null; stopRunning?.(); stopRunning = null }, FADE_STOP_MS)
  }

  const aside = (into: AudioNode, side: number): AudioNode & { pan?: AudioParam } => {
    if (!('createStereoPanner' in context)) return into
    const place = context.createStereoPanner()
    place.pan.value = side; place.connect(into)
    return place
  }

  /** Air or water that swells and goes back: noise so dark that nothing of it hisses, a little brighter the stronger it is. */
  function swell(into: AudioNode, at: number, { long, rise, dark, bright, loud }: { long: number; rise: number; dark: number; bright: number; loud: number }): void {
    const source = context.createBufferSource()
    source.buffer = instruments.hiss(); source.loop = true
    const top = at + long * rise
    let end: AudioNode = source
    // Once is not enough: through a single filter the top of it still comes as a hiss.
    for (let twice = 0; twice < 2; twice += 1) {
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'; filter.Q.value = -3
      filter.frequency.setValueAtTime(dark, at)
      filter.frequency.linearRampToValueAtTime(bright, top)
      filter.frequency.setTargetAtTime(dark, top, long * 0.25)
      end = end.connect(filter)
    }
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(loud * 0.28, at + long * rise * 0.55)
    gain.gain.linearRampToValueAtTime(loud, top)
    gain.gain.setTargetAtTime(0, top, (long * (1 - rise)) / 4)
    const from = Math.random() < 0.5 ? -0.5 : 0.5
    const place = aside(into, from)
    place.pan?.setValueAtTime(from, at)
    place.pan?.linearRampToValueAtTime(-from, at + long)
    end.connect(gain).connect(place)
    sounding.play(source, at, { from: Math.random() * 3, until: at + long * 1.2, done: () => { gain.disconnect(); if (place !== into) place.disconnect() } })
  }

  /** One tone that bends from a pitch to another: the whole of a bird's language. */
  function whistle(at: number, from: number, to: number, long: number, loud: number, into: AudioNode, onDone?: () => void): void {
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.frequency.setValueAtTime(from, at)
    tone.frequency.exponentialRampToValueAtTime(to, at + long)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(loud, at + long * 0.3)
    gain.gain.linearRampToValueAtTime(0, at + long)
    tone.connect(gain).connect(into)
    sounding.play(tone, at, { until: at + long + 0.02, done: () => { gain.disconnect(); onDone?.() } })
  }
  function whistles(count: number): { into: AudioNode; far: number; done: () => void } {
    const into = aside(out, Math.random() * 1.6 - 0.8)
    let left = count
    return { into, far: 0.35 + Math.random() * 0.65, done: () => { if (--left === 0 && into !== out) into.disconnect() } }
  }

  /** What happens, and how many seconds it takes. */
  const pass: Record<Passing, (at: number) => number> = {
    wind: at => { const long = 4 + Math.random() * 3; swell(levels.wind, at, { long, rise: 0.45, dark: 140, bright: 300 + Math.random() * 140, loud: 0.6 + Math.random() * 0.4 }); return long },
    sea: at => { const long = 5 + Math.random() * 2; swell(levels.sea, at, { long, rise: 0.32, dark: 200, bright: 520 + Math.random() * 200, loud: 0.6 + Math.random() * 0.4 }); return long },
    crickets: at => {
      const [side, tone, near] = CRICKETS[Math.floor(Math.random() * CRICKETS.length)]
      const times = 1 + Math.floor(Math.random() * 3)
      for (let time = 0; time < times; time += 1) {
        const source = context.createBufferSource()
        source.buffer = instruments.keep('chirp', () => chirp(context.sampleRate)); source.playbackRate.value = tone * (0.99 + Math.random() * 0.02)
        const gain = context.createGain()
        gain.gain.value = near * (0.8 + Math.random() * 0.2)
        const place = aside(levels.crickets, side)
        source.connect(gain).connect(place)
        sounding.play(source, at + time * 0.62, { done: () => { gain.disconnect(); if (place !== levels.crickets) place.disconnect() } })
      }
      return times * 0.62
    },
    doves: at => {
      const low = 430 + Math.random() * 60
      const notes = [[0, 1, 0.28, 0.6], [0.36, 1.22, 0.5, 1], [0.98, 1.02, 0.34, 0.7]] as const
      const { into, far, done } = whistles(notes.length)
      for (const [after, up, long, loud] of notes) whistle(at + after, low * up * 0.94, low * up, long, 0.11 * far * loud, into, done)
      return 1.3
    },
    song: at => {
      const base = 2500 + Math.random() * 1500
      const shape = 0.75 + Math.random() * 0.6
      const count = 2 + Math.floor(Math.random() * 5)
      const { into, far, done } = whistles(count)
      let when = at
      for (let note = 0; note < count; note += 1) {
        const from = base * (0.86 + Math.random() * 0.3)
        whistle(when, from, from * shape, 0.05 + Math.random() * 0.07, 0.09 * far, into, done)
        when += 0.09 + Math.random() * 0.09
      }
      return when - at
    },
  }

  return {
    set(next, now) {
      const around = new Set<Passing>([...(['wind', 'sea', 'crickets'] as const).filter(kind => next[kind] > 0), ...(next.birds ? [next.birds] : [])])
      for (const kind of due.keys()) if (!around.has(kind)) due.delete(kind)
      // Whoever comes has a moment of quiet first.
      for (const kind of around) if (!due.has(kind)) due.set(kind, now + QUIET[kind][0] * (0.3 + Math.random() * 0.7))
      for (const kind of Object.keys(FULL) as Kind[]) levels[kind].gain.setTargetAtTime(FULL[kind] * next[kind], context.currentTime, 0.5)
      if (next.water > 0) run(); else runDry()
    },
    due: () => Math.min(...due.values()),
    tend(now) {
      for (const [kind, at] of due) if (now >= at) {
        const [least, more] = QUIET[kind]
        due.set(kind, now + pass[kind](context.currentTime + 0.05) + least + Math.random() * more)
      }
    },
  }
}
