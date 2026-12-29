import recordingWorkletUrl from './recording-worklet.ts?worker&url'
import type { WaveSource } from '../../domain/audio/waveform'
import { PcmDelivery, type PcmSink } from './pcm-delivery'
import { WaveBuffer } from './wave-buffer'

export interface BrowserRecording {
  deviceLabel?: string

  wave: WaveSource
  cancel: () => void
  /** Settles once the core has everything that was heard. */
  finish: () => Promise<void>
}

/** The worklet hands over the last of what it has within so long, and the core takes the rest of a recording within so long.
 * After a page was busy for all that time, what has been waiting for it comes first. */
const LAST_MS = 5000, REST_MS = 30_000, GRACE_MS = 500

/** Everything goes to `push` while it is heard, so that nothing is left to be sent once somebody has finished speaking.
 * `onHeard` gets it at once, however busy the core is. `deviceId` is the stored selection; null records from the system
 * default. A selected device that is gone fails instead of recording from another one. A single recording ends after
 * `longest` seconds, and all of it may wait for the core: no word is lost because the page or the core was busy.
 * Listening goes on, and has to keep up. */
export async function startBrowserRecording(onError: (error: unknown) => void, push: PcmSink, deviceId: string | null = null, longest: number | null = null, onHeard: (samples: Float32Array) => void = () => {}): Promise<BrowserRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId === null ? true : { deviceId: { exact: deviceId } } }).catch((error: unknown) => {
    if (deviceId !== null && error instanceof Error && (error.name === 'OverconstrainedError' || error.name === 'NotFoundError')) {
      throw Object.assign(new Error('The selected microphone is not connected. Pick another one in Settings, or choose System default.'), { cause: error })
    }
    throw error
  })
  let context: AudioContext
  try { context = new AudioContext() }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error }
  let processor: AudioWorkletNode | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let finishing = false
  let complete: (() => void) | undefined
  let rejectFinish: ((error: Error) => void) | undefined
  const wave = new WaveBuffer(context.sampleRate)
  const cleanup = () => {
    if (stopped) return
    stopped = true
    delivery.cancel()
    clearTimeout(timer)
    stream.getTracks().forEach(track => track.stop())
    source?.disconnect()
    if (processor) { processor.port.onmessage = null; processor.port.close(); processor.disconnect() }
    void context.close().catch(onError)
  }
  const fail = (error: unknown) => { if (stopped) return; cleanup(); rejectFinish?.(error as Error); onError(error) }
  const delivery = longest === null ? new PcmDelivery(context.sampleRate, push, fail) : new PcmDelivery(context.sampleRate, push, fail, longest + LAST_MS / 1000)
  for (const track of stream.getAudioTracks?.() ?? []) {
    track.addEventListener('ended', () => fail(new Error('The microphone stopped sending audio. Check its connection.')))
  }
  const cancel = () => { cleanup(); rejectFinish?.(new Error('Recording was cancelled.')) }
  try {
    await context.audioWorklet.addModule(recordingWorkletUrl)
    await context.resume()
    source = context.createMediaStreamSource(stream)
    processor = new AudioWorkletNode(context, 'skellyspeak-recording')
    // The processor emits silence; connection keeps capture running without
    // monitoring the microphone through the speaker.
    source.connect(processor); processor.connect(context.destination)
    processor.onprocessorerror = () => fail(new Error('Microphone sample processing failed.'))
    processor.port.onmessage = (event: MessageEvent<Float32Array | 'finished'>) => {
      if (stopped) return
      if (event.data === 'finished') { complete?.(); return }
      const samples = event.data
      if (!(samples instanceof Float32Array)) { fail(new Error('Invalid microphone samples.')); return }
      wave.append(samples)
      onHeard(samples)
      delivery.enqueue(samples)
    }
    if (longest !== null) timer = setTimeout(() => fail(new Error('Recording exceeded two minutes. Please record a shorter message.')), longest * 1000)
    return {
      deviceLabel: stream.getAudioTracks?.()[0]?.label,
      cancel,
      wave,
      finish: () => new Promise<void>((resolve, reject) => {
        if (stopped || finishing) { reject(new Error('Recording is no longer active.')); return }
        finishing = true
        rejectFinish = reject
        const late = () => fail(new Error('Microphone did not finish delivering samples.'))
        const within = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => { timer = setTimeout(late, GRACE_MS) }, ms) }
        within(LAST_MS)
        complete = () => {
          within(REST_MS)
          void delivery.finish().then(() => { cleanup(); resolve() }, error => { cleanup(); reject(error) })
        }
        processor!.port.postMessage('finish')
      }),
    }
  } catch (error) { cleanup(); throw error }
}
