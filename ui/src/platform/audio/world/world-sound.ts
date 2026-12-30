import { reportFault } from '../../diagnostics/faults'
import { countsFor } from '../../diagnostics/resources'
import { mediaError } from '../media-error'
import { onVoices } from '../speech'
import { createBand, type Playing } from './band'
import { APART_S, LOUD, TAKES, drySound, type Dry } from './dry'
import { createEffects, type Effect } from './effects'
import { createSounding, type Sounding } from './sounding'
import { SILENCE, createOutdoors, type Outdoors, type Surroundings } from './surroundings'
import { PASSES, type Tune } from './tune'

/** Everything the world lets be heard, in one place: its music, what is around the
 * learner, and what they do. Voices always come first. When a conversation begins the music
 * dies away and only a breath of the outdoors is left, so there is nothing to break off when
 * the microphone opens; that last breath goes as well, or it would be recorded. Afterwards
 * all of it comes back as slowly as it went. Only a game that one plays with one's voice goes on being heard, with sounds that
 * the recorder cannot take for one (`dry.ts`). It begins as soon as there is something to hear.
 * The app may do that by itself on every platform; only in a browser does it wait for the first
 * touch or key press. And whenever there is nothing to hear for a while it sleeps, because a
 * phone stays awake for as long as sound is being made, however quiet it is. */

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
  /** What is heard while the microphone is on. */
  dry: GainNode
  knock: (dry: Dry) => void
  sounding: Sounding
}

const REST_S = 21
const AHEAD = 0.7
/** For how many seconds it stays awake after the last sound, and after something that somebody did: they are hardly done
 * yet, and waking takes a moment. */
const [STAYS_S, STAYS_FOR_THEM_S] = [3, 12]
/** What comes later than that is no longer heard with what it belongs to. */
const LATE_S = 0.4
/** A dry sound that would have to wait for so long until the one before is over says nothing any more. */
const DRY_LATE_S = 0.35
const TICK_MS = 140
const SUSPEND_AFTER_MS = 450
/** One page of the world may take the place of another without the music noticing. */
const AWAY_MS = 350
const REVERB_TAIL_MS = 1400

let studio: Studio | null = null
let allowed = true
let broken = false
let volumes = { music: 0.5, effects: 0.5 }
let voices: 'recording' | 'speaking' | null = null
/** So many games are being played that are heard while the microphone is on. */
let games = 0
let place: Place | null = null
/** Somebody is being talked with. */
let inside = false
/** There is something to be heard, and somebody to hear it. */
let wanted = false
let asleep = false
/** There is something to see already. */
let seen = false
let timer: ReturnType<typeof setTimeout> | null = null
let suspendTimer: ReturnType<typeof setTimeout> | null = null
let leaving: ReturnType<typeof setTimeout> | null = null
let next = { bar: 0, pass: 0, at: 0 }
/** The place whose music that is, also once the learner has left it. */
let played: Place | null = null
/** Until when the music rests, and until when it stays awake: by a clock that also runs while nothing is played. */
let [rests, stays] = [0, 0]
const clock = () => performance.now() / 1000

const loudness = () => !allowed || voices === 'recording' ? 0 : voices === 'speaking' ? 0.35 : 1
const musicWanted = () => allowed && place?.tune !== null && place?.tune !== undefined && !inside && volumes.music > 0 && loudness() > 0

/** `atOnce`, everything is as loud as it is meant to be from its first note on. */
function settle(atOnce = false): void {
  if (!studio) return
  const { context, music, around, doing, all, dry } = studio
  const ease = (gain: GainNode, to: number, within: number) => {
    gain.gain.cancelScheduledValues(context.currentTime)
    if (atOnce) gain.gain.setValueAtTime(to, context.currentTime); else gain.gain.setTargetAtTime(to, context.currentTime, within)
  }
  // From next to nothing this is no jolt. From a loud place, a spoken phrase out in the
  // village for instance, it still is quick enough for the microphone.
  ease(all, loudness(), voices === 'recording' ? 0.05 : 0.35)
  // Turning it off is meant at once; everything else comes and goes.
  ease(music, inside ? 0 : volumes.music * (place?.night ? 0.8 : 1), volumes.music ? (inside ? 0.7 : 1.2) : 0.05)
  ease(around, volumes.effects * (inside ? 0.3 : 1), volumes.effects ? 0.9 : 0.05)
  ease(doing, volumes.effects, 0.05)
  // Softer into an open microphone, and under a voice as everything else.
  ease(dry, allowed && games > 0 ? volumes.effects * (voices === 'recording' ? 0.6 : voices === 'speaking' ? 0.35 : 1) : 0, 0.04)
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
  const [music, around, doing, dry] = [gain(all), gain(all), gain(all), gain(limit)]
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
  const sounding = createSounding()
  const band = createBand(context, score, sounding)
  let [taken, quietFrom] = [0, 0]
  const knock = (sound: Dry) => {
    const { currentTime: now } = context, at = Math.max(now, quietFrom)
    if (at - now > DRY_LATE_S) return
    taken = (taken + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES
    const name = sound.kind === 'pop' ? `dry pop ${Math.min(sound.nth, 10)}` : `dry ${sound.kind} ${taken}`
    const source = context.createBufferSource(), loud = context.createGain()
    source.buffer = band.instruments.keep(name, () => drySound(sound, sound.kind === 'pop' ? 0 : taken, context.sampleRate))
    loud.gain.value = LOUD[sound.kind] * (sound.kind === 'knock' ? 0.35 + 0.65 * Math.max(0, Math.min(1, sound.power)) : 1)
    source.connect(loud).connect(dry)
    quietFrom = at + source.buffer.duration + APART_S
    sounding.play(source, at, { done: () => loud.disconnect() })
  }
  return { context, music, around, doing, all, dry, knock, setReverb, band, outdoors: createOutdoors(context, around, band.instruments, sounding), play: createEffects(context, doing, band.instruments, sounding), sounding }
}
countsFor('sounds', () => studio?.band.instruments.bytes() ?? 0)

const failed = (error: unknown) => reportFault('Village sound', mediaError(error, 'Resuming the village audio context'))
/** Has it play, now or, where a platform insists on a touch, once there was one. */
function wake(): Promise<void> {
  asleep = false
  return studio!.context.resume().then(tend, failed)
}

/** Writes down what is due before it is, and sleeps for as long as nothing is. */
function tend(): void {
  if (timer !== null) { clearTimeout(timer); timer = null }
  if (!studio || !wanted) return
  const { context, outdoors, sounding } = studio
  const now = clock()
  const due = Math.min(musicWanted() ? rests : Infinity, volumes.effects > 0 ? outdoors.due() : Infinity)
  if (sounding.any()) stays = Math.max(stays, now + STAYS_S)
  if (due > now && now > stays) {
    if (!asleep) { asleep = true; void context.suspend().catch(() => {}) }
    if (due < Infinity) timer = setTimeout(tend, (due - now) * 1000)
    return
  }
  if (asleep) { void wake(); return }
  // It has not been allowed to play yet, or is on its way.
  if (context.state !== 'running') return
  if (volumes.effects > 0) outdoors.tend(now)
  timer = setTimeout(tend, musicWanted() && now >= rests ? playMusic(now) : TICK_MS)
}

/** The next bars of the tune, and in how many milliseconds to go on with it. */
function playMusic(now: number): number {
  const { context, band } = studio!
  const { tune, night } = place as Place & { tune: Tune }
  const working = band.prepare(tune, next.bar, PASSES[next.pass % PASSES.length], night)
  // After a pause of any kind it picks up from here, never in a rush.
  if (next.at <= context.currentTime) {
    if (working) return 0
    next.at = context.currentTime + 0.12
  }
  while (next.at < context.currentTime + AHEAD) {
    const pass = PASSES[next.pass % PASSES.length]
    if (pass === 'rest') {
      rests = now + next.at - context.currentTime + REST_S
      next = { bar: 0, pass: next.pass + 1, at: 0 }
      band.instruments.tidy()
      return TICK_MS
    }
    band.bar(tune, next.bar, pass, next.at, night)
    const last = next.bar + 1 >= tune.melody.length || (pass === 'chords' && next.bar + 1 >= 4)
    next = { bar: last ? 0 : next.bar + 1, pass: last ? next.pass + 1 : next.pass, at: next.at + band.barOf(tune, night) }
  }
  return TICK_MS
}

/** Runs only while there is somebody to hear it. */
function run(): void {
  const audible = volumes.music > 0 || volumes.effects > 0
  wanted = seen && allowed && (place !== null || leaving !== null) && !broken && audible && (loudness() > 0 || (games > 0 && volumes.effects > 0)) && typeof AudioContext !== 'undefined'
  const first = wanted && !studio
  if (first) {
    try {
      studio = build()
      const { context } = studio
      context.onstatechange = () => { if (context.state === 'running') tend() }
      studio.outdoors.set(place?.surroundings ?? SILENCE, clock())
    } catch (error) { broken = true; reportFault('Village sound', mediaError(error, 'Creating the village audio context')); return }
  }
  if (!studio) return
  settle(first)
  const { context } = studio
  if (wanted) {
    if (suspendTimer !== null) { clearTimeout(suspendTimer); suspendTimer = null }
    if (context.state !== 'running' && !asleep) void wake()
    tend()
  } else {
    if (timer !== null) { clearTimeout(timer); timer = null }
    if (suspendTimer === null && context.state === 'running') {
      const wait = audible ? (voices === 'recording' ? 200 : SUSPEND_AFTER_MS) : 0
      suspendTimer = setTimeout(() => {
        suspendTimer = null
        if (studio && studio.context.state === 'running') void studio.context.suspend().catch(() => {})
      }, wait)
    }
  }
}

onVoices(now => { voices = now; run() })

/** The world has come out of the dark. Nothing is made ready for its sound before that picture is on the screen, or
 * somebody would wait for the one because of the other. */
export function worldIsSeen(): void { if (!seen) requestAnimationFrame(() => setTimeout(() => { seen = true; run() })) }

/** From a touch or a key press: from here on there can be sound in a browser, too. */
export function unlockWorldSound(): void { run() }

/** Whether the window is being looked at. */
export function setWorldSoundAllowed(value: boolean): void {
  if (allowed === value) return
  allowed = value
  run()
  if (!value) studio?.band.hush()
}

export function setWorldVolumes(next: { music: number; effects: number }): void { volumes = next; run() }

/** Where the learner is, or null where the world is not on screen. The same music goes on where it was when they are back,
 * and any other begins with its first bar. */
export function goToPlace(to: Place | null): void {
  const back = to !== null && place === null
  if (leaving !== null) { clearTimeout(leaving); leaving = null } else if (back) { next = { ...next, at: 0 }; rests = 0 }
  place = to
  if (to === null) leaving = setTimeout(() => { leaving = null; studio?.band.hush(); run() }, AWAY_MS)
  else if (to.tune !== played?.tune || to.night !== played.night) { studio?.band.hush(); next = { bar: 0, pass: 0, at: 0 }; rests = 0; played = to }
  studio?.outdoors.set(to?.surroundings ?? SILENCE, clock())
  run()
}

export function setInside(value: boolean): void { if (inside !== value) { inside = value; run() } }

function sounds(play: (studio: Studio) => void): void {
  if (!studio || !wanted || volumes.effects === 0) return
  const asked = clock()
  stays = asked + STAYS_FOR_THEM_S
  if (studio.context.state === 'running' && !asleep) play(studio)
  else void wake().then(() => { if (clock() - asked < LATE_S && studio?.context.state === 'running') play(studio) })
}

export function playEffect(effect: Effect): void { sounds(({ play }) => play(effect)) }

/** As long as a game is played with one's voice, its dry sounds are heard while the microphone is on. Gives back what ends that. */
export function hearDry(): () => void {
  let on = true
  games += 1; run()
  return () => { if (on) { on = false; games -= 1; run() } }
}
export function playDry(dry: Dry): void { if (games > 0) sounds(({ knock }) => knock(dry)) }
