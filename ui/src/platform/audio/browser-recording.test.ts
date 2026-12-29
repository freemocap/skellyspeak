import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startBrowserRecording } from './browser-recording'

type Heard = (event: { data: Float32Array | string }) => void
interface Port { onmessage: Heard | null; postMessage: () => void; close: () => void }

/** One for each recording: the port of its worklet, and what was let go of. */
let ports: Port[], stops: ReturnType<typeof vi.fn>[], closes: ReturnType<typeof vi.fn>[]
/** What the worklet still holds when it is told to finish. */
let rest: number[]

beforeEach(() => {
  ports = []; stops = []; closes = []; rest = []
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => {
    const stop = vi.fn(); stops.push(stop)
    return { getTracks: () => [{ stop }] }
  } } })
  vi.stubGlobal('AudioContext', class {
    sampleRate = 48000
    close = vi.fn(async () => {})
    constructor() { closes.push(this.close) }
    audioWorklet = { addModule: async () => {} }
    resume = async () => {}
    createMediaStreamSource = () => ({ connect() {}, disconnect() {} })
  })
  vi.stubGlobal('AudioWorkletNode', class {
    port: Port = { onmessage: null, postMessage: () => { if (rest.length) this.port.onmessage?.({ data: new Float32Array(rest) }); this.port.onmessage?.({ data: 'finished' }) }, close() {} }
    constructor() { ports.push(this.port) }
    connect() {}
    disconnect() {}
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const hears = (samples: number[]) => ports.at(-1)!.onmessage!({ data: new Float32Array(samples) })
const sent = (push: ReturnType<typeof vi.fn>) => push.mock.calls.map(([samples, rate, sequence]) => [Array.from(samples as Float32Array), rate, sequence])

it('sends on what is heard while it is heard, for one recording after the other, and lets go of each', async () => {
  const onError = vi.fn()
  for (const sample of [0.25, -0.5, 0.75]) {
    const push = vi.fn().mockResolvedValue(undefined)
    const recording = await startBrowserRecording(onError, push)
    hears([sample])
    await Promise.resolve()
    expect(sent(push)).toEqual([[[sample], 48000, 0]])
    await recording.finish()
    expect(push).toHaveBeenCalledOnce()
  }
  expect(stops).toHaveLength(3)
  for (const release of [...stops, ...closes]) expect(release).toHaveBeenCalledOnce()
  expect(onError).not.toHaveBeenCalled()
})

it('is finished once the last of it has been taken', async () => {
  let acknowledge!: () => void
  const push = vi.fn().mockImplementationOnce(() => new Promise<void>(resolve => { acknowledge = resolve })).mockResolvedValue(undefined)
  const recording = await startBrowserRecording(vi.fn(), push)
  hears([0.25])
  rest = [0.5]
  const done = recording.finish()
  expect(stops[0]).not.toHaveBeenCalled()
  acknowledge()
  await done
  expect(sent(push)).toEqual([[[0.25], 48000, 0], [[0.5], 48000, 1]])
  expect(stops[0]).toHaveBeenCalledOnce()
  expect(closes[0]).toHaveBeenCalledOnce()
})

it('loses nothing of a single recording while the core is busy, and tells at once what is heard', async () => {
  vi.useFakeTimers()
  let acknowledge!: () => void
  const onError = vi.fn(), onHeard = vi.fn()
  const push = vi.fn().mockImplementationOnce(() => new Promise<void>(resolve => { acknowledge = resolve })).mockResolvedValue(undefined)
  const recording = await startBrowserRecording(onError, push, null, 120, onHeard)
  const second = new Array<number>(48000).fill(0.5)
  for (let nth = 0; nth < 10; nth++) hears(second)
  expect(onHeard).toHaveBeenCalledTimes(10)
  expect(push).toHaveBeenCalledOnce()
  const done = recording.finish()
  // Longer than the worklet has for its last word.
  await vi.advanceTimersByTimeAsync(12_000)
  expect(onError).not.toHaveBeenCalled()
  acknowledge()
  await done
  expect(push.mock.calls.reduce((all, [samples]) => all + (samples as Float32Array).length, 0)).toBe(480_000)
  expect(onError).not.toHaveBeenCalled()
  expect(stops[0]).toHaveBeenCalledOnce()
})

it('has to keep up while it listens, and does not wait forever for a core that takes nothing', async () => {
  vi.useFakeTimers()
  const never = () => new Promise<void>(() => {})
  const listening = vi.fn(), single = vi.fn()
  await startBrowserRecording(listening, vi.fn(never))
  for (let nth = 0; nth < 3; nth++) hears(new Array<number>(48000).fill(0.5))
  expect(listening).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('fell behind') }))
  const recording = await startBrowserRecording(single, vi.fn(never), null, 120)
  hears([0.5])
  const done = expect(recording.finish()).rejects.toThrow('did not finish')
  await vi.advanceTimersByTimeAsync(30_500)
  await done
  expect(single).toHaveBeenCalledOnce()
})

it('says so when the core does not take what was heard', async () => {
  const onError = vi.fn(), refused = new Error('The core refused it')
  const recording = await startBrowserRecording(onError, vi.fn().mockRejectedValue(refused))
  hears([0.25])
  await vi.waitFor(() => expect(onError).toHaveBeenCalledExactlyOnceWith(refused))
  expect(stops[0]).toHaveBeenCalledOnce()
  await expect(recording.finish()).rejects.toThrow('no longer active')
})

it('ends a single recording after its longest time, while listening goes on', async () => {
  vi.useFakeTimers()
  const single = vi.fn(), listening = vi.fn(), push = vi.fn().mockResolvedValue(undefined)
  await startBrowserRecording(single, push, null, 120)
  const second = await startBrowserRecording(listening, push)
  await vi.advanceTimersByTimeAsync(120_000)
  expect(single).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('two minutes') }))
  expect(stops[0]).toHaveBeenCalledOnce()
  expect(listening).not.toHaveBeenCalled()
  second.cancel()
})

it('records from the selected browser device and refuses to substitute another one', async () => {
  const missing = Object.assign(new Error('no such device'), { name: 'OverconstrainedError' })
  const getUserMedia = vi.fn().mockRejectedValue(missing), push = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  await expect(startBrowserRecording(vi.fn(), push, 'usb-mic')).rejects.toThrow('The selected microphone is not connected')
  expect(getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { exact: 'usb-mic' } } })
  await expect(startBrowserRecording(vi.fn(), push)).rejects.toBe(missing)
  expect(getUserMedia).toHaveBeenLastCalledWith({ audio: true })
  expect(closes).toHaveLength(0)
})
