import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SILENCE } from './surroundings'
import type { Tune } from './tune'

const TUNE: Tune = { steps: 4, pace: 240, lead: 'marimba', answer: 'marimba', backing: 'nylon', melody: ['C4:4'], chords: [['C3', 'E4', 'G4']], picking: [[0, 0, 1]], drums: 'D...' }
const VILLAGE = { tune: TUNE, night: false, surroundings: SILENCE }

/** Just enough of the web's audio to follow what is turned up and down and what is started. */
class Param { value = 0; aim = 0; setValueAtTime(to: number) { this.value = this.aim = to } linearRampToValueAtTime() {} exponentialRampToValueAtTime() {} cancelScheduledValues() {} setTargetAtTime(to: number) { this.aim = to } }
const contexts: Context[] = []
class Context {
  currentTime = 0; sampleRate = 2000; state = 'running'; destination = {}; started = 0; suspended = 0; resumed = 0; into: { gain: Param }[] = []; joined: { gain: Param }[] = []
  panners: { disconnected: boolean; onended?: (() => void) | null }[] = []
  oscillators: { onended: (() => void) | null }[] = []
  constructor() { contexts.push(this) }
  node(more: object = {}) {
    const node = {
      gain: new Param(), frequency: new Param(), Q: new Param(), pan: new Param(), playbackRate: new Param(),
      disconnected: false, onended: null as (() => void) | null,
      disconnect() { node.disconnected = true },
      start: () => { this.started += 1 },
      stop() {},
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
  createBuffer(_: number, length: number) { return { duration: length / this.sampleRate, getChannelData: () => new Float32Array(length), copyToChannel() {} } }
  resume = async () => { this.state = 'running'; this.resumed += 1 }
  suspend = async () => { this.state = 'suspended'; this.suspended += 1 }
  /** Everything there is to hear goes through one volume before it leaves. */
  get heard() { expect(this.into).toHaveLength(1); return this.into[0].gain.aim }
}

let sound: typeof import('./world-sound')
let speech: typeof import('../speech')
beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); contexts.length = 0
  vi.stubGlobal('AudioContext', Context)
  sound = await import('./world-sound'); speech = await import('../speech')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
/** Time goes by, for the timers and for the music. */
const pass = (seconds: number) => { for (let left = seconds; left > 0; left -= 0.1) { for (const context of contexts) context.currentTime += 0.1; vi.advanceTimersByTime(100) } }
const playing = () => { sound.setWorldVolumes({ music: 1, effects: 1 }); sound.goToPlace(VILLAGE); sound.unlockWorldSound(); pass(1); return contexts[0] }

it('makes no sound before the first touch, and then plays on and on', () => {
  sound.goToPlace(VILLAGE)
  pass(1)
  expect(contexts).toHaveLength(0)
  sound.unlockWorldSound()
  pass(1)
  const [context] = contexts
  expect(context.heard).toBe(1)
  const soon = context.started
  pass(4)
  expect(context.started).toBeGreaterThan(soon)
})

it('is silent before a recording begins, and comes back after it', () => {
  const context = playing()
  const token = speech.beginCapture()
  expect(context.heard).toBe(0)
  const started = context.started
  sound.playEffect({ kind: 'press' })
  expect(context.started).toBe(started)
  speech.endCapture(token)
  expect(context.heard).toBe(1)
})

it('leaves nothing to break off by the time somebody speaks into the microphone', () => {
  const context = playing()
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

it('steps back while somebody is speaking', () => {
  const context = playing()
  speech.registerSpeechPlayback({ suspend: vi.fn(), setVolume: vi.fn() })
  expect(context.heard).toBeGreaterThan(0)
  expect(context.heard).toBeLessThan(0.4)
  speech.registerSpeechPlayback(null)
  expect(context.heard).toBe(1)
})

it.each([['the window is put away', () => sound.setWorldSoundAllowed(false)], ['the world is left', () => sound.goToPlace(null)]])('stops when %s', (_, leave) => {
  const context = playing()
  leave()
  const started = context.started
  pass(5)
  expect(context.started).toBe(started)
})

it('does without where there is no audio to be had', () => {
  vi.stubGlobal('AudioContext', undefined)
  sound.goToPlace(VILLAGE); sound.unlockWorldSound()
  expect(() => sound.playEffect({ kind: 'press' })).not.toThrow()
})

it('suspends the audio context when inactive or muted and resumes when active again', () => {
  const context = playing()
  expect(context.state).toBe('running')
  sound.setWorldSoundAllowed(false)
  pass(1)
  expect(context.state).toBe('suspended')
  expect(context.suspended).toBe(1)
  sound.setWorldSoundAllowed(true)
  expect(context.state).toBe('running')
  sound.setWorldVolumes({ music: 0, effects: 0 })
  pass(0.2)
  expect(context.state).toBe('suspended')
})

it('does not schedule music notes while muted or inside a conversation', () => {
  const context = playing()
  sound.setWorldVolumes({ music: 0, effects: 1 })
  const mutedStart = context.started
  pass(4)
  expect(context.started).toBe(mutedStart)
  sound.setWorldVolumes({ music: 1, effects: 1 })
  sound.setInside(true)
  const insideStart = context.started
  pass(4)
  expect(context.started).toBe(insideStart)
})

it('disconnects bird stereo panners once their whistles finish', () => {
  sound.setWorldVolumes({ music: 0, effects: 1 })
  sound.goToPlace({ tune: null, night: false, surroundings: { ...SILENCE, birds: 'doves' } })
  sound.unlockWorldSound()
  const [context] = contexts
  pass(25)
  expect(context.panners.length).toBeGreaterThan(0)
  expect(context.oscillators.length).toBeGreaterThan(0)
  for (const osc of context.oscillators) osc.onended?.()
  expect(context.panners.every(panner => panner.disconnected)).toBe(true)
})
