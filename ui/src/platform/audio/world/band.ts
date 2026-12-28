import { createInstruments, type Drum, type Instrument, type Instruments } from './instruments'
import type { Sounding } from './sounding'
import { notesOf, strokesOf, thirdBelow, pitchOf, type Pass, type Tune } from './tune'

/** Plays written music into any audio context, a bar at a time. */

/** How loud each part is, against a full scale of one. */
const LOUD = { lead: 0.33, third: 0.17, backing: 0.17, low: 0.2, dum: 0.2, tek: 0.085, shake: 0.05, clap: 0.07 } as const
/** A breath that holds is louder than a string that fades. */
const REED = 0.5

/** One thing that is played in a bar: how many seconds after its start, how loud, from which side, and for how long if it
 * is held. */
type Struck = { at: number; loud: number; side: number; long?: number } & ({ on: Instrument; pitch: number } | { drum: Drum })

/** Seconds that one step of a tune takes. Nights are slower. */
const stepOf = (tune: Tune, night: boolean) => 60 / (tune.pace * (night ? 0.84 : 1))

/** Everything that is played in one bar of a tune. */
function written(tune: Tune, index: number, pass: Pass, night: boolean): Struck[] {
  if (pass === 'rest') return []
  const step = stepOf(tune, night)
  const whole = tune.loud ?? 1
  const everybody = pass === 'everybody'
  const all: Struck[] = []
  const chord = tune.chords[index % tune.chords.length].map(note => pitchOf(note, tune.tuning))
  for (const [when, part, loud] of tune.picking) {
    const low = part === 0
    all.push({ on: low ? 'bass' : tune.backing, pitch: chord[part % chord.length], at: when * step, loud: (low ? LOUD.low : LOUD.backing) * loud * whole, side: low ? 0 : -0.28 })
  }
  if (pass !== 'chords') {
    const voice = everybody ? tune.answer : tune.lead
    for (const { at: when, long, pitch } of notesOf(tune.melody[index % tune.melody.length], tune.tuning)) {
      const held = voice === 'reed' ? long * step * 0.94 : undefined
      // The stress falls on the first of the bar.
      all.push({ on: voice, pitch, at: when * step, loud: whole * LOUD.lead * (when === 0 ? 1.08 : 0.92) * (night ? 0.8 : 1) * (voice === 'reed' ? REED : 1), side: 0.18, long: held })
      if (tune.thirds) all.push({ on: voice, pitch: thirdBelow(pitch, tune.thirds), at: when * step, loud: whole * LOUD.third * (night ? 0.8 : 1), side: 0.3, long: held })
    }
  }
  if (everybody && !night) for (const { at: when, drum } of strokesOf(tune.drums)) all.push({ drum, at: when * step, loud: LOUD[drum] * whole, side: drum === 'dum' ? 0 : 0.36 })
  return all
}

export interface Playing {
  /** Seconds one bar of a tune takes. */
  barOf: (tune: Tune, night: boolean) => number
  /** Works out one more note of a bar before it is played, and says whether there was one. A bar at once would hold up
   * whatever moves on the screen. */
  prepare: (tune: Tune, index: number, pass: Pass, night: boolean) => boolean
  /** Has bar number `index` begin at a moment of the context's clock. */
  bar: (tune: Tune, index: number, pass: Pass, at: number, night: boolean) => void
  /** Lets everything that sounds die away. */
  hush: () => void
  instruments: Instruments
}

export function createBand(context: BaseAudioContext, out: AudioNode, sounding: Sounding): Playing {
  const instruments = createInstruments(context)
  const notes = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  // People are never quite on the beat, nor twice equally loud.
  let state = 7
  const chance = () => { state = (state * 16807) % 2147483647; return state / 2147483647 }

  const made = (one: Struck): { buffer: AudioBuffer; rate: number } => 'drum' in one ? { buffer: instruments.drum(one.drum), rate: 1 } : instruments.note(one.on, one.pitch)

  function sound(one: Struck, at: number): void {
    const { loud, side, long } = one
    const { buffer, rate } = made(one)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const gain = context.createGain()
    const start = Math.max(context.currentTime, at + (chance() - 0.5) * 0.014)
    gain.gain.setValueAtTime(loud * (0.88 + chance() * 0.24), start)
    // Older web views have no panner; everything then comes from the middle.
    const place = side !== 0 && 'createStereoPanner' in context ? context.createStereoPanner() : null
    if (place) { place.pan.value = side; source.connect(gain).connect(place).connect(out) } else source.connect(gain).connect(out)
    const note = { source, gain }
    notes.add(note)
    // A held note ends when it is written to, not when its breath runs out.
    if (long !== undefined) gain.gain.setTargetAtTime(0, start + long, 0.11)
    sounding.play(source, start, { until: long === undefined ? undefined : start + long + 0.8, done: () => { notes.delete(note); gain.disconnect(); place?.disconnect() } })
  }

  return {
    instruments,
    barOf: (tune, night) => stepOf(tune, night) * tune.steps,
    prepare(tune, index, pass, night) {
      const before = instruments.bytes()
      return written(tune, index, pass, night).some(one => { made(one); return instruments.bytes() > before })
    },
    bar(tune, index, pass, at, night) { for (const one of written(tune, index, pass, night)) sound(one, at + one.at) },
    hush() {
      for (const { source, gain } of notes) {
        gain.gain.cancelScheduledValues(context.currentTime)
        gain.gain.setTargetAtTime(0, context.currentTime, 0.12)
        source.stop(context.currentTime + 0.7)
      }
    },
  }
}
