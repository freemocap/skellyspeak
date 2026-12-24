import { createInstruments, type Instruments } from './instruments'
import { notesOf, strokesOf, thirdBelow, pitchOf, type Pass, type Tune } from './tune'

/** Plays written music into any audio context, a bar at a time. */

/** How loud each part is, against a full scale of one. */
const LOUD = { lead: 0.33, third: 0.17, backing: 0.17, low: 0.2, dum: 0.2, tek: 0.085, shake: 0.05, clap: 0.07 } as const
/** A breath that holds is louder than a string that fades. */
const REED = 0.5

export interface Playing {
  /** Seconds one bar of a tune takes. Nights are slower. */
  barOf: (tune: Tune, night: boolean) => number
  /** Has bar number `index` begin at a moment of the context's clock. */
  bar: (tune: Tune, index: number, pass: Pass, at: number, night: boolean) => void
  /** Lets everything that sounds die away. */
  hush: () => void
  instruments: Instruments
}

export function createBand(context: BaseAudioContext, out: AudioNode): Playing {
  const instruments = createInstruments(context)
  const sounding = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  // People are never quite on the beat, nor twice equally loud.
  let state = 7
  const chance = () => { state = (state * 16807) % 2147483647; return state / 2147483647 }

  function sound(buffer: AudioBuffer, rate: number, at: number, loud: number, side: number, long?: number): void {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const gain = context.createGain()
    const start = Math.max(context.currentTime, at + (chance() - 0.5) * 0.014)
    gain.gain.setValueAtTime(loud * (0.88 + chance() * 0.24), start)
    // Older web views have no panner; everything then comes from the middle.
    const place = side !== 0 && 'createStereoPanner' in context ? context.createStereoPanner() : null
    if (place) { place.pan.value = side; source.connect(gain).connect(place).connect(out) } else source.connect(gain).connect(out)
    const entry = { source, gain }
    sounding.add(entry)
    source.onended = () => { sounding.delete(entry); gain.disconnect(); place?.disconnect() }
    source.start(start)
    // A held note ends when it is written to, not when its breath runs out.
    if (long !== undefined) { gain.gain.setTargetAtTime(0, start + long, 0.11); source.stop(start + long + 0.8) }
  }

  return {
    instruments,
    barOf: (tune, night) => (60 / (tune.pace * (night ? 0.84 : 1))) * tune.steps,
    bar(tune, index, pass, at, night) {
      if (pass === 'rest') return
      const step = 60 / (tune.pace * (night ? 0.84 : 1))
      const chord = tune.chords[index % tune.chords.length].map(note => pitchOf(note, tune.tuning))
      const whole = tune.loud ?? 1
      const everybody = pass === 'everybody'
      for (const [when, part, loud] of tune.picking) {
        const pitch = chord[part % chord.length]
        const low = part === 0
        const { buffer, rate } = instruments.note(low ? 'bass' : tune.backing, pitch)
        sound(buffer, rate, at + when * step, (low ? LOUD.low : LOUD.backing) * loud * whole, low ? 0 : -0.28)
      }
      if (pass !== 'chords') {
        const voice = everybody ? tune.answer : tune.lead
        for (const { at: when, long, pitch } of notesOf(tune.melody[index % tune.melody.length], tune.tuning)) {
          const { buffer, rate } = instruments.note(voice, pitch)
          // The stress falls on the first of the bar.
          const loud = whole * LOUD.lead * (when === 0 ? 1.08 : 0.92) * (night ? 0.8 : 1) * (voice === 'reed' ? REED : 1)
          const held = voice === 'reed' ? long * step * 0.94 : undefined
          sound(buffer, rate, at + when * step, loud, 0.18, held)
          if (!tune.thirds) continue
          const under = instruments.note(voice, thirdBelow(pitch, tune.thirds))
          sound(under.buffer, under.rate, at + when * step, whole * LOUD.third * (night ? 0.8 : 1), 0.3, held)
        }
      }
      if (everybody && !night) for (const { at: when, drum } of strokesOf(tune.drums)) sound(instruments.drum(drum), 1, at + when * step, LOUD[drum] * whole, drum === 'dum' ? 0 : 0.36)
    },
    hush() {
      for (const { source, gain } of sounding) {
        gain.gain.cancelScheduledValues(context.currentTime)
        gain.gain.setTargetAtTime(0, context.currentTime, 0.12)
        source.stop(context.currentTime + 0.7)
      }
    },
  }
}
