import { reportFault } from '../../diagnostics/faults'
import { mediaError } from '../media-error'
import { onVoices } from '../speech'
import { createBand, type Playing } from './band'
import { createEffects, type Effect } from './effects'
import { SILENCE, createOutdoors, type Outdoors, type Surroundings } from './surroundings'
import { PASSES, type Tune } from './tune'

/** Everything the world lets be heard, in one place: its music, what is around the
 * learner, and what they do. Voices always come first. When a conversation begins the music
 * dies away and only a breath of the outdoors is left, so there is nothing to break off when
 * the microphone opens; that last breath goes as well, or it would be recorded. Afterwards
 * all of it comes back as slowly as it went. It begins with the first touch or key press,
 * because no platform lets a page make a sound before that. */

export interface Place {
  tune: Tune | null
  night: boolean
  surroundings: Surroundings
}

interface Studio {
  context: AudioContext
  music: GainNode
  around: GainNode
  doing: GainNode
  /** Turned down for voices, whatever the volumes are. */
  all: GainNode
  setReverb: (on: boolean) => void
  band: Playing
  outdoors: Outdoors
  play: (effect: Effect) => void
}

const REST_MS = 21_000
const AHEAD = 0.7
const TICK_MS = 140
const SUSPEND_AFTER_MS = 450
const REVERB_TAIL_MS = 1400

let studio: Studio | null = null
let allowed = true
let touched = false
let broken = false
let volumes = { music: 0.5, effects: 0.5 }
let voices: 'recording' | 'speaking' | null = null
let place: Place | null = null
/** Somebody is being talked with. */
let inside = false
let timer: ReturnType<typeof setInterval> | null = null
let suspendTimer: ReturnType<typeof setTimeout> | null = null
let next = { bar: 0, pass: 0, at: 0 }

const loudness = () => !allowed || voices === 'recording' ? 0 : voices === 'speaking' ? 0.35 : 1
const musicWanted = () => allowed && place?.tune !== null && place?.tune !== undefined && !inside && volumes.music > 0 && loudness() > 0

function settle(): void {
  if (!studio) return
  const { context, music, around, doing, all } = studio
  const ease = (gain: GainNode, to: number, within: number) => { gain.gain.cancelScheduledValues(context.currentTime); gain.gain.setTargetAtTime(to, context.currentTime, within) }
  // From next to nothing this is no jolt. From a loud place, a spoken phrase out in the
  // village for instance, it still is quick enough for the microphone.
  ease(all, loudness(), voices === 'recording' ? 0.05 : 0.35)
  // Turning it off is meant at once; everything else comes and goes.
  ease(music, inside ? 0 : volumes.music * (place?.night ? 0.8 : 1), volumes.music ? (inside ? 0.7 : 1.2) : 0.05)
  ease(around, volumes.effects * (inside ? 0.3 : 1), volumes.effects ? 0.9 : 0.05)
  ease(doing, volumes.effects, 0.05)
  studio.setReverb(musicWanted())
}

/** An echo as short as a courtyard's. */
function echo(context: AudioContext): ConvolverNode {
  const long = Math.floor(context.sampleRate * 1.1)
  const room = context.createBuffer(2, long, context.sampleRate)
  for (const side of [0, 1]) {
    const samples = room.getChannelData(side)
    for (let index = 0; index < long; index += 1) samples[index] = (Math.random() * 2 - 1) * (1 - index / long) ** 3.2
  }
  const node = context.createConvolver()
  node.buffer = room
  return node
}

function build(): Studio {
  const context = new AudioContext({ latencyHint: 'playback' })
  const gain = (into: AudioNode, level = 0) => { const node = context.createGain(); node.gain.value = level; node.connect(into); return node }
  // However much sounds at once, it never distorts.
  const limit = context.createDynamicsCompressor()
  limit.threshold.value = -8; limit.ratio.value = 12; limit.attack.value = 0.004; limit.release.value = 0.18
  limit.connect(context.destination)
  const all = gain(limit)
  const [music, around, doing] = [gain(all), gain(all), gain(all)]
  const wet = gain(music, 0.16)
  const score = context.createGain()
  score.connect(music)
  let room: ConvolverNode | null = null
  let reverbOn = false
  let reverbDrop: ReturnType<typeof setTimeout> | null = null
  const setReverb = (on: boolean) => {
    if (on) {
      if (reverbDrop !== null) { clearTimeout(reverbDrop); reverbDrop = null }
      if (!reverbOn) {
        room ??= echo(context)
        score.connect(room)
        room.connect(wet)
        reverbOn = true
      }
      return
    }
    if (!reverbOn || reverbDrop !== null) return
    reverbDrop = setTimeout(() => {
      reverbDrop = null
      if (!reverbOn || !room) return
      try { score.disconnect(room) } catch { /* mock or already disconnected */ }
      room.disconnect()
      reverbOn = false
    }, REVERB_TAIL_MS)
  }
  const band = createBand(context, score)
  return { context, music, around, doing, all, setReverb, band, outdoors: createOutdoors(context, around, band.instruments), play: createEffects(context, doing, band.instruments) }
}

/** Writes the next bars down before they are due. */
function tend(): void {
  if (!studio || studio.context.state !== 'running' || loudness() === 0) return
  const { context, band, outdoors } = studio
  if (volumes.effects > 0) outdoors.tend()
  const tune = place?.tune
  if (!tune || inside || volumes.music === 0) return
  const now = context.currentTime
  // After a pause of any kind it picks up from here, never in a rush.
  if (next.at < now) next.at = now + 0.12
  while (next.at < now + AHEAD) {
    const pass = PASSES[next.pass % PASSES.length]
    if (pass === 'rest') { next = { bar: 0, pass: next.pass + 1, at: next.at + REST_MS / 1000 }; break }
    band.bar(tune, next.bar, pass, next.at, place!.night)
    const last = next.bar + 1 >= tune.melody.length || (pass === 'chords' && next.bar + 1 >= 4)
    next = { bar: last ? 0 : next.bar + 1, pass: last ? next.pass + 1 : next.pass, at: next.at + band.barOf(tune, place!.night) }
  }
}

/** Runs only while there is somebody to hear it. */
function run(): void {
  const audible = volumes.music > 0 || volumes.effects > 0
  const wanted = allowed && place !== null && touched && !broken && audible && loudness() > 0 && typeof AudioContext !== 'undefined'
  if (wanted && !studio) {
    try { studio = build(); studio.outdoors.set(place!.surroundings) }
    catch (error) { broken = true; reportFault('Village sound', mediaError(error, 'Creating the village audio context')); return }
  }
  if (!studio) return
  settle()
  const { context } = studio
  if (wanted) {
    if (suspendTimer !== null) { clearTimeout(suspendTimer); suspendTimer = null }
    if (context.state !== 'running' && context.state !== 'closed') void context.resume().catch((error: unknown) => reportFault('Village sound', mediaError(error, 'Resuming the village audio context')))
    if (timer === null) timer = setInterval(tend, TICK_MS)
  } else {
    if (timer !== null) { clearInterval(timer); timer = null }
    if (suspendTimer === null && context.state === 'running' && typeof context.suspend === 'function') {
      const wait = audible ? (voices === 'recording' ? 200 : SUSPEND_AFTER_MS) : 0
      suspendTimer = setTimeout(() => {
        suspendTimer = null
        if (studio && studio.context.state === 'running') void studio.context.suspend().catch(() => {})
      }, wait)
    }
  }
}

onVoices(now => { voices = now; run() })

/** From a touch or a key press: from here on there can be sound. */
export function unlockWorldSound(): void { touched = true; run() }

/** Whether the window is being looked at. */
export function setWorldSoundAllowed(value: boolean): void {
  if (allowed === value) return
  allowed = value
  run()
  if (!value) studio?.band.hush()
}

export function setWorldVolumes(next: { music: number; effects: number }): void { volumes = next; run() }

/** Where the learner is, or null where the world is not on screen. */
export function goToPlace(to: Place | null): void {
  const moved = to?.tune !== place?.tune || to?.night !== place?.night
  place = to
  if (moved) { studio?.band.hush(); next = { bar: 0, pass: 0, at: 0 } }
  studio?.outdoors.set(to?.surroundings ?? SILENCE)
  run()
}

export function setInside(value: boolean): void { if (inside !== value) { inside = value; settle() } }

export function playEffect(effect: Effect): void {
  if (!studio || studio.context.state !== 'running' || loudness() === 0 || volumes.effects === 0) return
  studio.play(effect)
}
