import type { AudioInspection, ListeningSettings, ListeningStatus, LiveSpectrogram, RecordingOwner, RecordingStarted, TranscriptionInspectionResult, UnderstoodTake } from '../../src/generated/contracts'

const RATE = 1000

/** A microphone for the previews: it hears the same recording again and again, and what was said in it is always `text`.
 * Where Practice listens on, one attempt is cut each time the recording has been heard. */
export function createMicrophoneStandIn({ spectrogram, ...recording }: AudioInspection, text: string): { answer: (command: string, args: unknown) => unknown } {
  let count = 0, began = 0, read = 0, stopped: number | null = null, owner: RecordingOwner = recording.owner, settings: ListeningSettings | null = null
  const since = () => ((stopped ?? performance.now()) - began) / 1000
  const frames = spectrogram.bins.length, step = spectrogram.frameSeconds, long = frames * step
  // As loud as the picture is at that moment, so that the line and the picture belong together.
  const loudness = spectrogram.bins.map(bins => Math.max(0, 1 + bins.reduce<number>((most, bin) => Math.max(most, bin ?? spectrogram.dbMin), spectrogram.dbMin) / 60) ** 2)
  const id = () => `recording-${count}`
  const start = (args: unknown): RecordingStarted => {
    count += 1; began = performance.now(); stopped = null; read = 0; owner = (args as { owner: RecordingOwner }).owner
    return { recordingId: id(), samplesPerSecond: RATE, browserCapture: false, browserDeviceId: null, deviceLabel: 'Built-in microphone' }
  }
  const picture = (args: unknown): LiveSpectrogram | null => {
    const { afterSeconds } = args as { afterSeconds: number | null }, end = since(), first = afterSeconds === null ? 0 : Math.round(afterSeconds / step) + 1, last = Math.floor(end / step)
    if (last <= first) return null
    const nths = Array.from({ length: last - first }, (_, nth) => first + nth)
    return { endSeconds: end, data: { ...spectrogram, frameStartSeconds: nths.map(nth => nth * step), bins: nths.map(nth => spectrogram.bins[nth % frames]!) } }
  }
  const status = (): ListeningStatus => {
    const heard = Math.floor(since() / long)
    return { recordingId: id(), listening: stopped === null, speaking: stopped === null, queued: 0, processing: false, completed: heard, failure: null, settings: settings!, levelDb: -24, noiseFloorDb: -58, thresholdDb: settings!.thresholdDb, ignoredTakes: 0,
      takes: Array.from({ length: heard }, (_, nth) => ({ recordingId: `${id()}-${nth + 1}`, number: nth + 1, startSeconds: nth * long, endSeconds: (nth + 0.92) * long, cutSeconds: (nth + 1) * long, state: 'completed', failure: null, text: null })) }
  }
  return {
    answer(command, args) {
      switch (command) {
        case 'mic_start': return start(args)
        case 'mic_listen_start': settings = (args as { settings: ListeningSettings }).settings; return start(args)
        case 'mic_wave': {
          const from = read; read = Math.floor(since() * RATE)
          return Array.from({ length: read - from }, (_, nth) => { const at = (from + nth) / RATE; return loudness[Math.floor(at / step) % frames]! * Math.sin(at * 1400) })
        }
        case 'mic_spectrogram': case 'mic_listen_spectrogram': return picture(args)
        case 'mic_listen_status': return status()
        case 'mic_listen_tune': settings = (args as { settings: ListeningSettings }).settings; return null
        case 'mic_listen_stop': stopped = performance.now(); return null
        case 'mic_cancel': case 'mic_listen_discard': return null
        case 'mic_transcribe': return { recordingId: (args as { recordingId: string }).recordingId, owner, text } satisfies UnderstoodTake
        case 'inspect_take': return { text, inspection: { ...recording, spectrogram, recordingId: (args as { recordingId: string }).recordingId, owner }, audioBase64: '', diagnostics: null } satisfies TranscriptionInspectionResult
        default: return undefined
      }
    },
  }
}
