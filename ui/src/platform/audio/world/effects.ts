import { createFootsteps, type Ground } from './footsteps'
import { ring } from './grains'
import { noise, type Instruments } from './instruments'
import type { Sounding } from './sounding'

/** Short sounds with a cause that can be seen. */
export type Effect =
  | { kind: 'step'; on: Ground }
  | { kind: 'press' | 'open' | 'close' | 'door' | 'clouds' | 'hammer' | 'bought' | 'drip' | 'bloom' }
  /** A small wooden piece laid down, and one that is turned over. */
  | { kind: 'tile' | 'turn' }
  /** On the stairs of how hard talks are: a stone put in place, a step up, and a step down. */
  | { kind: 'stone' | 'climb' | 'descend' }
  /** A town is on SkellyNet: the wave that goes out from there. And its line has reached another one, the `nth` from 0 on. */
  | { kind: 'wave' }
  | { kind: 'line'; nth: number }
  /** In the gym: the `nth` plate goes up, one stays down, and a lamp is lit. */
  | { kind: 'clank'; nth: number }
  | { kind: 'thud' | 'lamp' }
  /** With gloves on: a fist lands on the bag, as hard as `power` from 0 to 1, or it goes past. The small bag rattles against its board, and
   * a bell rings for a round. */
  | { kind: 'punch'; power: number }
  | { kind: 'whiff' | 'rattle' | 'bell' }
  /** In the café: something is put on the tray, and somebody comes in through the door with the bell on it. */
  | { kind: 'cup' | 'shop bell' }
  /** Brambles growing over everything, for as long as they take. */
  | { kind: 'brambles'; seconds: number }
  /** One syllable of somebody's voice, at their pitch in Hz. */
  | { kind: 'syllable'; voice: number }

/** Each line rings a step higher than the one before it, on a scale where everything goes together. */
const STEPS = [64, 67, 69, 72, 74, 76, 79, 81] as const

interface Puff { type: BiquadFilterType; tone: number; sharp: number; long: number; loud: number; to?: number; rise?: number }

const LEAVES_S = 1.9
/** Leaves that turn over one after another, more and more of them and then fewer. */
function leaves(rate: number): Float32Array<ArrayBuffer> {
  const random = noise(57)
  const chance = () => (random() + 1) / 2
  const samples = new Float32Array(Math.floor(rate * LEAVES_S))
  for (let leaf = 0; leaf < 320; leaf += 1) ring(samples, rate, { at: (LEAVES_S - 0.05) * (chance() + chance()) / 2, tone: 800 * 3.4 ** chance(), fades: 0.0015 + 0.003 * chance(), loud: chance() ** 2.5 })
  return samples
}

/** So many slaps there are, and never the same one twice in a row. */
export const SLAPS = 5
/** Leather on leather: many small pieces of it give way at once, and none of them rings on. */
export function slap(rate: number, take: number): Float32Array<ArrayBuffer> {
  const random = noise(311 + take * 23)
  const chance = () => (random() + 1) / 2
  const samples = new Float32Array(Math.floor(rate * 0.13))
  for (let piece = 0; piece < 70; piece += 1) {
    const tone = 310 * 10 ** (chance() ** 1.4)
    ring(samples, rate, { at: 0.0015 + 0.017 * chance() ** 2, tone, fades: 0.002 + 2.2 / tone * (0.4 + chance()), loud: (0.3 + chance()) * (420 / tone) ** 0.3 })
  }
  let most = 0
  for (const sample of samples) most = Math.max(most, Math.abs(sample))
  for (let index = 0; index < samples.length; index += 1) samples[index] *= 0.9 / most
  return samples
}

export function createEffects(context: BaseAudioContext, out: AudioNode, instruments: Instruments, sounding: Sounding) {
  let [last, slapped] = [0, 0]
  const tread = createFootsteps(context, out, instruments, sounding)

  function puff({ type, tone, sharp, long, loud, to, rise = 0.003 }: Puff, at: number): void {
    const source = context.createBufferSource()
    source.buffer = instruments.hiss()
    const filter = context.createBiquadFilter()
    filter.type = type; filter.Q.value = sharp
    filter.frequency.setValueAtTime(tone * (0.9 + Math.random() * 0.2), at)
    if (to) filter.frequency.exponentialRampToValueAtTime(to, at + long)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(loud * (0.8 + Math.random() * 0.4), at + rise)
    gain.gain.setTargetAtTime(0, at + rise, long / 3)
    source.connect(filter).connect(gain).connect(out)
    sounding.play(source, at, { from: Math.random() * 3, until: at + rise + long * 2.5, done: () => gain.disconnect() })
  }
  function tone(frequency: number, at: number, long: number, loud: number, type: OscillatorType = 'sine', to = frequency): void {
    const source = context.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(frequency, at)
    if (to !== frequency) source.frequency.exponentialRampToValueAtTime(to, at + long)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(loud, at + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0008, at + long)
    source.connect(gain).connect(out)
    sounding.play(source, at, { until: at + long + 0.02, done: () => gain.disconnect() })
  }
  function played({ buffer, rate }: { buffer: AudioBuffer; rate: number }, at: number, loud: number): void {
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = buffer; source.playbackRate.value = rate; gain.gain.value = loud
    source.connect(gain).connect(out)
    sounding.play(source, at, { done: () => gain.disconnect() })
  }

  const plucked = (instrument: 'marimba' | 'bell' | 'nylon', pitch: number, at: number, loud: number): void => played(instruments.note(instrument, pitch), at, loud)

  /** Between two people a vowel is mostly its two strongest overtones. */
  function syllable(voice: number, at: number): void {
    const pitch = voice * (0.92 + Math.random() * 0.2)
    const vowel = [[700, 1200], [420, 2000], [320, 2300], [480, 900]][Math.floor(Math.random() * 4)]
    const source = context.createOscillator()
    source.type = 'sawtooth'
    source.frequency.setValueAtTime(pitch, at); source.frequency.linearRampToValueAtTime(pitch * 0.94, at + 0.08)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.42, at + 0.012); gain.gain.linearRampToValueAtTime(0, at + 0.085)
    for (const [index, frequency] of vowel.entries()) {
      const throat = context.createBiquadFilter()
      throat.type = 'bandpass'; throat.frequency.value = frequency; throat.Q.value = 5 + index * 2
      source.connect(throat).connect(gain)
    }
    gain.connect(out)
    sounding.play(source, at, { until: at + 0.1, done: () => gain.disconnect() })
  }

  return (effect: Effect): void => {
    const now = context.currentTime
    switch (effect.kind) {
      case 'step': tread(effect.on, now); return
      case 'syllable': if (now - last < 0.06) return; last = now; syllable(effect.voice, now); return
      case 'press': tone(620, now, 0.05, 0.24, 'triangle', 480); puff({ type: 'bandpass', tone: 2200, sharp: 1, long: 0.016, loud: 0.2 }, now); return
      case 'tile': tone(340 * (0.94 + Math.random() * 0.12), now, 0.045, 0.26, 'triangle', 240); puff({ type: 'bandpass', tone: 1500, sharp: 1.6, long: 0.014, loud: 0.34 }, now); return
      case 'turn': puff({ type: 'bandpass', tone: 2600, sharp: 0.8, long: 0.05, loud: 0.16, rise: 0.012, to: 1500 }, now); tone(430, now + 0.03, 0.035, 0.12, 'triangle', 360); return
      case 'stone': tone(196 * (0.95 + Math.random() * 0.1), now, 0.09, 0.2, 'triangle', 128); puff({ type: 'bandpass', tone: 1700, sharp: 2, long: 0.02, loud: 0.3 }, now); return
      case 'climb': for (const [index, pitch] of [60, 67, 72].entries()) plucked('marimba', pitch, now + index * 0.1, 0.12); return
      case 'descend': for (const [index, pitch] of [64, 57].entries()) plucked('marimba', pitch, now + index * 0.12, 0.09); return
      // Two notes a fifth apart that swell as the wave spreads, and what is plucked over them stands in the same chord.
      case 'wave':
        for (const [low, loud] of [[130.8, 0.15], [196, 0.09]]) { tone(low, now, 1.5, loud); tone(low * 2, now + 0.12, 1.2, loud * 0.4) }
        for (const [index, pitch] of [48, 55, 60].entries()) plucked('marimba', pitch, now + index * 0.09, 0.13)
        return
      case 'line': plucked('bell', STEPS[Math.min(effect.nth, STEPS.length - 1)], now, 0.13); plucked('marimba', STEPS[Math.min(effect.nth, STEPS.length - 1)] - 12, now, 0.08); return
      // Iron on iron: overtones that are no multiples of one another, each gone sooner than the one below it.
      case 'clank': {
        const low = 440 * 2 ** ((STEPS[effect.nth % STEPS.length] - 69) / 12)
        for (const [over, loud, long] of [[1, 0.1, 0.42], [2.76, 0.05, 0.3], [5.4, 0.026, 0.17], [8.93, 0.013, 0.09]]) tone(low * over, now, long, loud)
        return
      }
      case 'thud': tone(120, now, 0.16, 0.2, 'sine', 60); return
      case 'lamp': plucked('bell', 86, now, 0.14); return
      // The weight of the bag is below, the leather over it, and the chain rings a little when it was hit hard.
      case 'punch': {
        const power = Math.max(0, Math.min(1, effect.power)), take = slapped = (slapped + 1 + Math.floor(Math.random() * (SLAPS - 1))) % SLAPS
        tone(112 - power * 14, now, 0.13 + power * 0.1, 0.08 + power * 0.19, 'sine', 42)
        tone(240 - power * 30, now, 0.05 + power * 0.035, 0.05 + power * 0.11, 'triangle', 120)
        played({ buffer: instruments.keep(`slap${take}`, () => slap(context.sampleRate, take)), rate: 1.16 - power * 0.3 }, now, 0.13 + power * 0.43)
        if (power > 0.6) for (const [nth, high] of [1480, 2110].entries()) tone(high * (0.97 + Math.random() * 0.06), now + 0.045 + nth * 0.05, 0.07, 0.012 * power)
        return
      }
      // Air that is pushed aside, dark and over at once.
      case 'whiff': puff({ type: 'lowpass', tone: 260, sharp: 2, long: 0.09, loud: 0.42, rise: 0.075, to: 620 }, now); return
      // It hits the board before it, behind it, and before it again.
      case 'rattle':
        for (const [nth, loud] of [0.32, 0.21, 0.14].entries()) {
          const at = now + nth * 0.064, low = 236 * (0.95 + Math.random() * 0.1) * (nth === 1 ? 0.88 : 1)
          tone(low, at, 0.055, loud, 'triangle', low * 0.66); tone(low * 2.9, at, 0.026, loud * 0.42)
        }
        return
      case 'bell':
        for (const [over, loud, long] of [[1, 0.09, 1.5], [1.005, 0.055, 1.35], [2.02, 0.042, 0.85], [2.74, 0.03, 0.5], [4.07, 0.014, 0.24]]) tone(830 * over, now, long, loud)
        return
      // Porcelain on silver, never quite the same.
      case 'cup': {
        const high = 1900 * (0.94 + Math.random() * 0.12)
        for (const [over, loud, long] of [[1, 0.07, 0.09], [1.72, 0.045, 0.07], [2.9, 0.02, 0.05]]) tone(high * over, now, long, loud)
        return
      }
      case 'shop bell': for (const [nth, pitch] of [91, 88, 91].entries()) plucked('bell', pitch, now + nth * 0.085, 0.055 - nth * 0.012); return
      case 'open': plucked('marimba', 67, now, 0.13); plucked('marimba', 74, now + 0.06, 0.13); return
      case 'close': plucked('marimba', 71, now, 0.1); plucked('marimba', 64, now + 0.06, 0.1); return
      // A latch, hinges, and the door falling to.
      case 'door':
        puff({ type: 'bandpass', tone: 2400, sharp: 3, long: 0.02, loud: 0.5 }, now)
        tone(118, now + 0.04, 0.2, 0.05, 'sawtooth', 176)
        tone(150, now + 0.3, 0.09, 0.3, 'triangle', 78); puff({ type: 'lowpass', tone: 300, sharp: 0.8, long: 0.07, loud: 0.9 }, now + 0.3)
        return
      case 'clouds': puff({ type: 'lowpass', tone: 170, sharp: -3, long: 1.1, loud: 0.5, rise: 0.45, to: 420 }, now); return
      case 'hammer': tone(190, now, 0.09, 0.32, 'triangle', 120); puff({ type: 'bandpass', tone: 2600, sharp: 2, long: 0.03, loud: 0.3 }, now); return
      case 'drip': tone(1150 * (0.9 + Math.random() * 0.2), now, 0.07, 0.2, 'sine', 2100); return
      // Leaves turning over, and bells going up as each bramble flowers.
      case 'bloom':
        played({ buffer: instruments.keep('leaves', () => leaves(context.sampleRate)), rate: 1 }, now, 0.16)
        for (const [index, pitch] of [64, 67, 71, 74, 76, 79, 83].entries()) plucked('bell', pitch, now + 0.1 + index * 0.13, 0.1)
        return
      // The ground stirs, and stems creak and snap: one here and there at first, and then all of them.
      case 'brambles': {
        const { seconds } = effect
        puff({ type: 'lowpass', tone: 85, sharp: 0.7, long: seconds * 0.7, loud: 0.9, rise: seconds * 0.5, to: 170 }, now)
        for (let share = 0.02; share < 0.95; share += (0.055 - share * 0.045) * (0.5 + Math.random())) {
          const at = now + share * seconds
          const low = 55 + Math.random() * 60
          tone(low, at, 0.16 + Math.random() * 0.2, 0.05 + share * 0.05, 'sawtooth', low * (0.7 + Math.random() * 0.7))
          if (Math.random() > 0.45) puff({ type: 'bandpass', tone: 1500 + Math.random() * 1600, sharp: 2.5, long: 0.03, loud: 0.1 + share * 0.16 }, at + Math.random() * 0.1)
        }
        return
      }
      case 'bought': for (const [index, pitch] of [72, 76, 79, 84].entries()) plucked('bell', pitch, now + index * 0.075, 0.12); return
    }
  }
}
