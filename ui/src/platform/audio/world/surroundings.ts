import type { Instruments } from './instruments'

/** What can be heard outdoors, from nothing (0) to close by (1). */
export interface Surroundings {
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
const FULL: Record<Kind, number> = { wind: 0.28, water: 0.18, sea: 0.5, crickets: 0.08 }

export interface Outdoors {
  set: (next: Surroundings) => void
  /** Lets birds sing and gusts pass, for the next while. Called again and again. */
  tend: () => void
}

const FADE_STOP_MS = 2200

/** Wind, water and what lives there. Everything is noise and simple tones, shaped. */
export function createOutdoors(context: AudioContext, out: AudioNode, instruments: Instruments): Outdoors {
  const levels = {} as Record<Kind, GainNode>
  const activeLoops = new Map<Kind, () => void>()
  const stopTimers = new Map<Kind, ReturnType<typeof setTimeout>>()
  let current = SILENCE
  let singDue = 0
  let gustDue = 0

  const filtered = (type: BiquadFilterType, frequency: number, sharp: number, into: AudioNode) => {
    const filter = context.createBiquadFilter()
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = sharp
    filter.connect(into)
    return filter
  }
  const running = (buffer: AudioBuffer, rate: number, into: readonly AudioNode[]) => {
    const source = context.createBufferSource()
    source.buffer = buffer; source.loop = true; source.playbackRate.value = rate
    for (const node of into) source.connect(node)
    source.start(0, Math.random() * buffer.duration)
    return () => {
      try { source.stop() } catch { /* already stopped */ }
      source.disconnect()
      for (const node of into) node.disconnect()
    }
  }
  const level = (kind: Kind) => { const gain = context.createGain(); gain.gain.value = 0; gain.connect(out); levels[kind] = gain; return gain }

  const gusts = context.createGain()
  gusts.gain.value = 0.7
  gusts.connect(level('wind'))
  const water = level('water')
  const sea = level('sea')
  const crickets = level('crickets')

  function startLoop(kind: Kind): void {
    const pendingStop = stopTimers.get(kind)
    if (pendingStop !== undefined) { clearTimeout(pendingStop); stopTimers.delete(kind) }
    if (activeLoops.has(kind)) return
    if (kind === 'wind') {
      const filter = filtered('bandpass', 420, 0.5, gusts)
      activeLoops.set(kind, running(instruments.hiss(), 0.7, [filter]))
      return
    }
    if (kind === 'water') {
      const high = filtered('bandpass', 1500, 0.8, water)
      const low = filtered('bandpass', 520, 1.4, water)
      activeLoops.set(kind, running(instruments.hiss(), 1, [high, low]))
      return
    }
    if (kind === 'sea') {
      // Waves come in and go out about every nine seconds.
      const waves = context.createGain()
      waves.gain.value = 0.5
      waves.connect(sea)
      const tide = context.createOscillator()
      const pull = context.createGain()
      tide.frequency.value = 0.11; pull.gain.value = 0.42
      tide.connect(pull).connect(waves.gain); tide.start()
      const low = filtered('lowpass', 520, 0.3, waves)
      const stopNoise = running(instruments.hiss(), 0.5, [low])
      activeLoops.set(kind, () => {
        stopNoise()
        try { tide.stop() } catch { /* already stopped */ }
        tide.disconnect(); pull.disconnect(); waves.disconnect()
      })
      return
    }
    const cricketBuffer = instruments.keep('crickets', () => {
      const { sampleRate } = context
      const samples = new Float32Array(Math.floor(sampleRate * 2.6))
      // Three short scrapes, a pause, and somebody farther off who answers.
      for (const [from, tone, loud] of [[0.1, 4350, 1], [0.95, 4350, 0.9], [1.35, 4710, 0.4], [2.1, 4350, 1]]) for (let scrape = 0; scrape < 3; scrape += 1) {
        const start = Math.floor((from + scrape * 0.052) * sampleRate)
        const long = Math.floor(0.034 * sampleRate)
        for (let index = 0; index < long; index += 1) samples[start + index] += Math.sin((2 * Math.PI * tone * index) / sampleRate) * Math.sin((Math.PI * index) / long) ** 2 * loud
      }
      return samples
    })
    const source = context.createBufferSource()
    source.buffer = cricketBuffer; source.loop = true; source.playbackRate.value = 1
    source.connect(crickets)
    source.start(0, Math.random() * cricketBuffer.duration)
    activeLoops.set(kind, () => {
      try { source.stop() } catch { /* already stopped */ }
      source.disconnect()
    })
  }

  function scheduleStopLoop(kind: Kind): void {
    if (!activeLoops.has(kind) || stopTimers.has(kind)) return
    const timer = setTimeout(() => {
      stopTimers.delete(kind)
      if (current[kind] > 0) return
      const stop = activeLoops.get(kind)
      if (stop) { activeLoops.delete(kind); stop() }
    }, FADE_STOP_MS)
    stopTimers.set(kind, timer)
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
    tone.onended = () => { gain.disconnect(); onDone?.() }
    tone.start(at); tone.stop(at + long + 0.02)
  }

  function sing(kind: 'song' | 'doves', at: number): void {
    const place = 'createStereoPanner' in context ? context.createStereoPanner() : null
    if (place) { place.pan.value = Math.random() * 1.6 - 0.8; place.connect(out) }
    const into = place ?? out
    const far = 0.35 + Math.random() * 0.65
    const finish = (count: number) => {
      let left = count
      return () => { if (--left === 0) place?.disconnect() }
    }
    if (kind === 'doves') {
      const low = 430 + Math.random() * 60
      const notes = [[0, 1, 0.28, 0.6], [0.36, 1.22, 0.5, 1], [0.98, 1.02, 0.34, 0.7]] as const
      const done = finish(notes.length)
      for (const [after, up, long, loud] of notes) whistle(at + after, low * up * 0.94, low * up, long, 0.11 * far * loud, into, done)
      return
    }
    const base = 2500 + Math.random() * 1500
    let when = at
    const shape = 0.75 + Math.random() * 0.6
    const count = 2 + Math.floor(Math.random() * 5)
    const done = finish(count)
    for (let note = 0; note < count; note += 1) {
      const from = base * (0.86 + Math.random() * 0.3)
      whistle(when, from, from * shape, 0.05 + Math.random() * 0.07, 0.11 * far, into, done)
      when += 0.09 + Math.random() * 0.09
    }
  }

  return {
    set(next) {
      current = next
      for (const kind of Object.keys(FULL) as Kind[]) {
        const target = FULL[kind] * next[kind]
        if (target > 0) startLoop(kind)
        else scheduleStopLoop(kind)
        levels[kind].gain.setTargetAtTime(target, context.currentTime, 0.5)
      }
    },
    tend() {
      const now = context.currentTime
      if (current.wind > 0 && now > gustDue) {
        const long = 2.5 + Math.random() * 4
        gusts.gain.setTargetAtTime(0.35 + Math.random() * 0.65, now, long / 3)
        gustDue = now + long
      }
      if (current.birds && now > singDue) {
        if (singDue > 0) sing(current.birds, now + 0.05)
        singDue = now + (current.birds === 'doves' ? 7 : 2.4) + Math.random() * (current.birds === 'doves' ? 12 : 6)
      }
    },
  }
}
