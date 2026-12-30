import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SILENCE, type Surroundings } from './surroundings'
import type { Tune } from './tune'

const TUNE: Tune = { steps: 4, pace: 240, lead: 'marimba', answer: 'marimba', backing: 'nylon', melody: ['C4:4'], chords: [['C3', 'E4', 'G4']], picking: [[0, 0, 1]], drums: 'D...' }
const VILLAGE = { tune: TUNE, night: false, surroundings: SILENCE }
/** One note under each bar, over the first bar one more, and over the second one four. */
const TWO_BARS: Tune = { ...TUNE, melody: ['C4:4', 'C4:1 D4:1 E4:1 F4:1'], picking: [[0, 0, 1]], drums: '....' }

/** Just enough of the web's audio to follow what is turned up and down and what is started. */
class Param { value = 0; aim = 0; setValueAtTime(to: number) { this.value = this.aim = to } linearRampToValueAtTime() {} exponentialRampToValueAtTime() {} cancelScheduledValues() {} setTargetAtTime(to: number) { this.aim = to } }
const contexts: Context[] = []
class Context {
  currentTime = 0; sampleRate = 2000; state = 'running'; destination = {}; started = 0; suspended = 0; resumed = 0; made = 0; into: { gain: Param }[] = []; joined: { gain: Param }[] = []
  panners: { disconnected: boolean; onended?: (() => void) | null }[] = []
  oscillators: { onended: (() => void) | null }[] = []
  /** From when to when each thing sounds. What nobody stops goes on for as long as it is, or forever. */
  sounds: { from: number; to: number; over?: () => void }[] = []
  constructor() { contexts.push(this) }
  node(more: object = {}) {
    const node = {
      gain: new Param(), frequency: new Param(), Q: new Param(), pan: new Param(), playbackRate: new Param(),
      disconnected: false, onended: null as (() => void) | null,
      disconnect() { node.disconnected = true },
      buffer: null as { duration: number } | null, loop: false, own: null as { from: number; to: number; over?: () => void } | null,
      start: (at = this.currentTime) => { this.started += 1; node.own = { from: at, to: node.buffer && !node.loop ? at + node.buffer.duration : Infinity, over: () => node.onended?.() }; this.sounds.push(node.own) },
      stop: (at = this.currentTime) => { if (node.own) node.own.to = Math.min(node.own.to, at) },
      ...more,
      connect: (to: object) => { if (to === this.limit) this.into.push(node); if (to === this.into[0]) this.joined.push(node); return to },
    }
    return node
  }
  limit = this.node({ threshold: new Param(), ratio: new Param(), attack: new Param(), release: new Param() })
  createDynamicsCompressor() { return this.limit }
  createGain() { return this.node() }
  createBiquadFilter() { return this.node() }
  createBufferSource() { return this.node() }
  createOscillator() { const osc = this.node(); this.oscillators.push(osc); return osc }
  createConvolver() { return this.node() }
  createStereoPanner() { const panner = this.node(); this.panners.push(panner); return panner }
  createBuffer(_: number, length: number) { this.made += 1; return { length, duration: length / this.sampleRate, getChannelData: () => new Float32Array(length), copyToChannel() {} } }
  resume = async () => { this.state = 'running'; this.resumed += 1 }
  suspend = async () => { this.state = 'suspended'; this.suspended += 1 }
  /** Its clock stands still while it is suspended. */
  goOn(seconds: number) {
    if (this.state !== 'running') return
    this.currentTime += seconds
    for (const sound of this.sounds) if (sound.to <= this.currentTime) { sound.over?.(); sound.over = undefined }
  }
  /** For how many seconds until now there was anything to hear. */
  get filled() {
    let [sum, until] = [0, 0]
    for (const { from, to } of [...this.sounds].sort((a, b) => a.from - b.from)) { const end = Math.min(to, this.currentTime); if (end > until) { sum += end - Math.max(from, until); until = end } }
    return sum
  }
  /** Everything there is to hear goes through one volume before it leaves, and beside it what a game may play into an open microphone. */
  get heard() { expect(this.into).toHaveLength(2); return this.into[0].gain.aim }
  get dry() { return this.into[1].gain.aim }
}

let sound: typeof import('./world-sound')
let speech: typeof import('../speech')
beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); contexts.length = 0
  vi.stubGlobal('AudioContext', Context)
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => setTimeout(draw, 16))
  sound = await import('./world-sound'); speech = await import('../speech')
  sound.worldIsSeen()
  await vi.advanceTimersByTimeAsync(20)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
/** Time goes by, for the timers and for the music. */
const pass = async (seconds: number) => { for (let left = seconds; left > 0.001; left -= 0.1) { for (const context of contexts) context.goOn(0.1); await vi.advanceTimersByTimeAsync(100) } }
const playing = async () => { sound.setWorldVolumes({ music: 1, effects: 1 }); sound.goToPlace(VILLAGE); await pass(1); return contexts[0] }

it('plays as soon as there is something to play, at its full volume and with its melody', async () => {
  sound.setWorldVolumes({ music: 0.5, effects: 1 })
  sound.goToPlace({ ...VILLAGE, tune: TWO_BARS })
  const [context] = contexts
  // It does not creep in: this is what it is set to, not only where it is going.
  expect(context.into[0].gain.value).toBe(1)
  expect(context.joined[0].gain.value).toBe(0.5)
  await pass(0.2)
  // The note below, and the first one of the melody.
  expect(context.started).toBe(2)
  await pass(4)
  expect(context.started).toBeGreaterThan(8)
})

it('makes nothing ready for it before there is something to see', async () => {
  vi.resetModules()
  const early = await import('./world-sound')
  early.goToPlace(VILLAGE)
  await pass(3)
  expect(contexts).toHaveLength(0)
  early.worldIsSeen()
  // The picture is on its way to the screen.
  expect(contexts).toHaveLength(0)
  await pass(0.3)
  expect(contexts).toHaveLength(1)
  expect(contexts[0].started).toBeGreaterThan(0)
})

it('works its notes out one at a time, so that nothing on the screen waits for a whole bar', async () => {
  sound.goToPlace({ ...VILLAGE, tune: { ...TWO_BARS, melody: ['C4:1 E4:1 G4:1 B4:1', 'D5:1 F5:1 A5:1 C6:1'] } })
  const [context] = contexts
  // The echo, and the first note.
  expect(context.made).toBe(2)
  const each: number[] = []
  for (let step = 0; step < 60; step += 1) {
    const before = context.made
    await vi.advanceTimersToNextTimerAsync()
    context.goOn(0.1)
    each.push(context.made - before)
  }
  expect(context.started).toBeGreaterThan(10)
  // Besides those two, eight more.
  expect(context.made).toBe(10)
  expect(Math.max(...each)).toBe(1)
})

it('waits for a touch only where the platform insists on one', async () => {
  let touched = false
  vi.stubGlobal('AudioContext', class extends Context { state = 'suspended'; resume = async () => { if (touched) this.state = 'running' } })
  sound.goToPlace(VILLAGE)
  await pass(1)
  expect(contexts).toHaveLength(1)
  expect(contexts[0].started).toBe(0)
  touched = true
  sound.unlockWorldSound()
  await pass(1)
  expect(contexts[0].started).toBeGreaterThan(0)
})

it('goes on with its music when the same place is on screen again, and starts over somewhere else', async () => {
  const [here, elsewhere] = [{ ...VILLAGE, tune: TWO_BARS }, { ...VILLAGE, tune: { ...TWO_BARS } }]
  sound.goToPlace(here)
  await pass(0.2)
  const [context] = contexts
  /** How many notes the next bar has that begins, once they have gone somewhere. */
  const next = async (...to: Parameters<typeof sound.goToPlace>[0][]) => { const before = context.started; to.forEach(sound.goToPlace); for (let tries = 0; context.started === before && tries < 20; tries += 1) await pass(0.1); return context.started - before }
  // One page takes the place of another, and nothing of the music is lost.
  expect(await next(null, here)).toBe(5)
  // It is left for a while, and goes on from there.
  sound.goToPlace(null); await pass(5)
  expect(await next(here)).toBe(2)
  expect(await next(elsewhere)).toBe(2)
})

it.each<[string, Partial<Surroundings>]>([['gusts', { wind: 1 }], ['waves', { sea: 1 }], ['crickets', { crickets: 1 }], ['birds', { birds: 'song' }], ['doves', { birds: 'doves' }]])('leaves it quiet between %s', async (_, what) => {
  sound.setWorldVolumes({ music: 0, effects: 1 })
  sound.goToPlace({ tune: null, night: false, surroundings: { ...SILENCE, ...what } })
  await pass(240)
  const [context] = contexts
  expect(context.sounds.length).toBeGreaterThan(5)
  expect(context.filled).toBeLessThan(0.6 * 240)
})

it('sleeps while there is nothing to hear, and wakes for the next gust', async () => {
  sound.setWorldVolumes({ music: 1, effects: 1 })
  sound.goToPlace({ tune: null, night: false, surroundings: { ...SILENCE, wind: 1 } })
  await pass(200)
  const [context] = contexts
  expect(context.sounds.length).toBeGreaterThan(5)
  expect(context.suspended).toBeGreaterThan(5)
  // Awake no longer than for what there was, and a little while after it.
  expect(context.currentTime).toBeLessThan(130)
  sound.goToPlace({ tune: null, night: false, surroundings: SILENCE })
  await pass(15)
  const [asleep, resumed] = [context.currentTime, context.resumed]
  await pass(100)
  expect([context.currentTime, context.resumed]).toEqual([asleep, resumed])
})

it('wakes for what somebody does, and for the music when a talk is over', async () => {
  const context = await playing()
  sound.setInside(true)
  await pass(10)
  expect(context.state).toBe('suspended')
  const before = context.started
  sound.playEffect({ kind: 'tile' }); sound.playEffect({ kind: 'press' })
  await pass(0.1)
  // Each is a tone and a knock.
  expect(context.started - before).toBe(4)
  // They may well press the next one in a moment.
  await pass(10)
  expect(context.state).toBe('running')
  await pass(4)
  expect(context.state).toBe('suspended')
  sound.setInside(false)
  await pass(0.3)
  expect(context.state).toBe('running')
  expect(context.started - before).toBeGreaterThan(4)
})

it('rests between two rounds of its music, and goes on by itself', async () => {
  sound.setWorldVolumes({ music: 1, effects: 1 })
  sound.goToPlace({ ...VILLAGE, tune: TWO_BARS })
  // Two bars of a second each, four times, and then nothing.
  await pass(14)
  const [context] = contexts
  expect(context.state).toBe('suspended')
  const before = context.started
  await pass(18)
  expect(context.state).toBe('running')
  expect(context.started).toBeGreaterThan(before)
})

it('says how much memory its notes take', async () => {
  const { countedResources } = await import('../../diagnostics/resources')
  await playing()
  expect(countedResources().find(({ name }) => name === 'sounds')!.bytes).toBeGreaterThan(1000)
})

it('lets no more steps be heard than somebody makes who runs', async () => {
  const context = await playing()
  sound.setWorldVolumes({ music: 0, effects: 1 })
  const before = context.started
  // His feet are quicker than anybody's.
  for (let step = 0; step < 30; step += 1) { sound.playEffect({ kind: 'step', on: 'grass' }); context.currentTime += 0.17 }
  expect(context.started - before).toBe(15)
})

it('is silent before a recording begins, and comes back after it', async () => {
  const context = await playing()
  const token = speech.beginCapture()
  expect(context.heard).toBe(0)
  const started = context.started
  sound.playEffect({ kind: 'press' })
  expect(context.started).toBe(started)
  speech.endCapture(token)
  expect(context.heard).toBe(1)
})

it('leaves nothing to break off by the time somebody speaks into the microphone', async () => {
  const context = await playing()
  /** The music and the outdoors, in the order they are joined to what is heard. */
  const parts = () => context.joined.map(node => node.gain.aim)
  expect(parts()[0]).toBe(1)
  sound.setInside(true)
  expect(parts()[0]).toBe(0)
  expect(parts()[1]).toBeLessThan(0.5)
  const quiet = parts()
  const token = speech.beginCapture()
  speech.endCapture(token)
  expect(parts()).toEqual(quiet)
  sound.setInside(false)
  expect(parts()[0]).toBe(1)
})

it('goes on being heard in a game that is played with one\'s voice, and only there', async () => {
  const context = await playing()
  const token = speech.beginCapture()
  expect(context.dry).toBe(0)
  let before = context.started
  sound.playDry({ kind: 'pop', nth: 0 })
  expect(context.started).toBe(before)
  const over = sound.hearDry()
  expect(context.heard).toBe(0)
  expect(context.dry).toBeGreaterThan(0.3)
  before = context.started
  sound.playDry({ kind: 'pop', nth: 0 })
  await pass(3)
  expect(context.started).toBe(before + 1)
  // It does not fall asleep in the middle of the game.
  expect(context.state).toBe('running')
  over(); over()
  expect(context.dry).toBe(0)
  await pass(1)
  expect(context.state).toBe('suspended')
  speech.endCapture(token)
})

it('never lets two dry sounds run into one, which an open microphone would take for a voice', async () => {
  const context = await playing(), over = sound.hearDry(), before = context.sounds.length
  // Three of them at the same moment, and one that would come too late to say anything.
  for (let nth = 0; nth < 5; nth += 1) sound.playDry({ kind: 'pop', nth })
  const made = context.sounds.slice(before)
  expect(made.length).toBeGreaterThan(1)
  expect(made.length).toBeLessThan(5)
  for (let nth = 1; nth < made.length; nth += 1) expect(made[nth].from - made[nth - 1].to).toBeGreaterThan(0.1)
  over()
})

it('steps back while somebody is speaking', async () => {
  const context = await playing()
  speech.registerSpeechPlayback({ suspend: vi.fn(), setVolume: vi.fn() })
  expect(context.heard).toBeGreaterThan(0)
  expect(context.heard).toBeLessThan(0.4)
  speech.registerSpeechPlayback(null)
  expect(context.heard).toBe(1)
})

it.each([['the window is put away', () => sound.setWorldSoundAllowed(false)], ['the world is left', () => sound.goToPlace(null)]])('stops when %s', async (_, leave) => {
  const context = await playing()
  leave()
  const started = context.started
  await pass(5)
  expect(context.started).toBe(started)
})

it('does without where there is no audio to be had', async () => {
  vi.stubGlobal('AudioContext', undefined)
  sound.goToPlace(VILLAGE); sound.unlockWorldSound()
  expect(() => sound.playEffect({ kind: 'press' })).not.toThrow()
})

it('suspends the audio context when inactive or muted and resumes when active again', async () => {
  const context = await playing()
  expect(context.state).toBe('running')
  sound.setWorldSoundAllowed(false)
  await pass(1)
  expect(context.state).toBe('suspended')
  expect(context.suspended).toBe(1)
  sound.setWorldSoundAllowed(true)
  expect(context.state).toBe('running')
  sound.setWorldVolumes({ music: 0, effects: 0 })
  await pass(0.2)
  expect(context.state).toBe('suspended')
})

it('does not schedule music notes while muted or inside a conversation', async () => {
  const context = await playing()
  sound.setWorldVolumes({ music: 0, effects: 1 })
  const mutedStart = context.started
  await pass(4)
  expect(context.started).toBe(mutedStart)
  sound.setWorldVolumes({ music: 1, effects: 1 })
  sound.setInside(true)
  const insideStart = context.started
  await pass(4)
  expect(context.started).toBe(insideStart)
})

it('lets a town that joins the network be heard, and every line that arrives, however many there are', async () => {
  sound.setWorldVolumes({ music: 0, effects: 1 })
  sound.goToPlace({ tune: null, night: false, surroundings: SILENCE })
  await pass(1)
  const [context] = contexts, starts = async (effect: Parameters<typeof sound.playEffect>[0]) => { const before = context.started; sound.playEffect(effect); await pass(0.1); return context.started - before }
  expect(await starts({ kind: 'wave' })).toBeGreaterThan(3)
  // More of them than there are steps on the scale.
  for (let nth = 0; nth < 12; nth += 1) expect(await starts({ kind: 'line', nth })).toBe(2)
  await pass(4)
  // None of it goes on.
  expect(context.sounds.every(({ to }) => to <= context.currentTime)).toBe(true)
})

it('disconnects bird stereo panners once their whistles finish', async () => {
  sound.setWorldVolumes({ music: 0, effects: 1 })
  sound.goToPlace({ tune: null, night: false, surroundings: { ...SILENCE, birds: 'doves' } })
  const [context] = contexts
  await pass(25)
  expect(context.panners.length).toBeGreaterThan(0)
  expect(context.oscillators.length).toBeGreaterThan(0)
  sound.goToPlace({ tune: null, night: false, surroundings: SILENCE })
  await pass(3)
  expect(context.panners.every(panner => panner.disconnected)).toBe(true)
})
