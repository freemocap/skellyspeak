import type { AudioInspection, ListeningMode, ListeningSettings, ListeningStatus, ListeningTake, LiveSpectrogram, RecordingOwner, RecordingStarted, TranscriptionInspectionResult, UnderstoodTake } from '../../src/generated/contracts'

const RATE = 1000
/** After so long whatever was said last is understood, in seconds. */
const UNDERSTOOD = 0.4
/** Whoever says one thing after the other begins once the first of them is there, which is after they have been counted in. */
const COUNTED_IN = 2.2

/** One thing out of several that are said into the same recording, from here to there. */
export interface Part { start: number; end: number; text: string }

/** A microphone for the previews: it hears the same recording again and again, and what was said in it is always `text`.
 * Where Practice listens on, one attempt is cut each time the recording has been heard. `spoken` can have something else
 * said into a recording, by whom it belongs to, and several things one after the other where it goes on listening. */
export function createMicrophoneStandIn({ spectrogram: usual, ...recording }: AudioInspection, always: string, spoken: (owner: RecordingOwner, recording: string, mode: ListeningMode | null) => { seen: AudioInspection; text: string; parts?: readonly Part[] } | null = () => null): { answer: (command: string, args: unknown) => unknown } {
  let [mode, parts]: [ListeningMode | null, readonly Part[]] = [null, []]
  let count = 0, began = 0, read = 0, stopped: number | null = null, owner: RecordingOwner = recording.owner, settings: ListeningSettings | null = null
  const since = () => ((stopped ?? performance.now()) - began) / 1000
  let [spectrogram, text] = [usual, always], frames = 0, step = 0, long = 0, loudness: number[] = []
  const hears = (next: typeof usual, said: string) => {
    spectrogram = next; text = said; frames = next.bins.length; step = next.frameSeconds; long = frames * step
    // As loud as the picture is at that moment, so that the line and the picture belong together.
    loudness = next.bins.map(bins => Math.max(0, 1 + bins.reduce<number>((most, bin) => Math.max(most, bin ?? next.dbMin), next.dbMin) / 60) ** 2)
  }
  hears(usual, always)
  const id = () => `recording-${count}`
  const start = (args: unknown): RecordingStarted => {
    count += 1; began = performance.now(); stopped = null; read = 0; owner = (args as { owner: RecordingOwner }).owner
    const own = spoken(owner, id(), mode)
    parts = (own?.parts ?? []).map(part => ({ ...part, start: part.start + COUNTED_IN, end: part.end + COUNTED_IN }))
    if (own) hears(own.seen.spectrogram, own.text); else hears(usual, always)
    return { recordingId: id(), samplesPerSecond: RATE, browserCapture: false, browserDeviceId: null, deviceLabel: 'Built-in microphone' }
  }
  /** What is heard at one moment. After the last thing was said it is quiet, and before the first one too. */
  const heard = (nth: number) => {
    const at = nth - (mode === 'flow' ? Math.round(COUNTED_IN / step) : 0)
    return (mode === 'flow' || mode === 'once') && (at < 0 || at >= frames) ? spectrogram.bins[0]!.map(() => spectrogram.dbMin) : spectrogram.bins[at % frames]!
  }
  const picture = (args: unknown): LiveSpectrogram | null => {
    const { takeId } = args as { takeId?: string }, part = takeId ? parts[Number(takeId.split('-').at(-1)) - 1] : undefined
    if (part) {
      const bins = Array.from({ length: Math.ceil((part.end - part.start) / step) }, (_, nth) => heard(Math.floor(part.start / step) + nth))
      return { endSeconds: part.end - part.start, data: { ...spectrogram, frameStartSeconds: bins.map((_, nth) => nth * step), bins } }
    }
    const { afterSeconds } = args as { afterSeconds: number | null }, end = since(), first = afterSeconds === null ? 0 : Math.round(afterSeconds / step) + 1, last = Math.floor(end / step)
    if (last <= first) return null
    const nths = Array.from({ length: last - first }, (_, nth) => first + nth)
    return { endSeconds: end, data: { ...spectrogram, frameStartSeconds: nths.map(nth => nth * step), bins: nths.map(heard) } }
  }
  const status = (): ListeningStatus => {
    if (mode === 'flow') {
      const now = since(), over = parts.filter(({ end }) => end + settings!.pauseMs / 1000 <= now || (stopped !== null && end <= now)), late = stopped === null ? now : (performance.now() - began) / 1000
      const takes = over.map(({ start: from, end, text: said }, nth): ListeningTake => { const known = end + settings!.pauseMs / 1000 + UNDERSTOOD <= late; return { recordingId: `${id()}-${nth + 1}`, number: nth + 1, startSeconds: from, endSeconds: end, cutSeconds: end + settings!.pauseMs / 1000, state: known ? 'completed' : 'processing', failure: null, text: known ? said : null } })
      const waiting = takes.filter(({ state }) => state === 'processing').length
      return { recordingId: id(), listening: stopped === null, speaking: false, queued: 0, processing: waiting > 0, completed: takes.length - waiting, failure: null, settings: settings!, levelDb: -24, noiseFloorDb: -58, thresholdDb: settings!.thresholdDb, ignoredTakes: 0, takes }
    }
    const once = mode === 'once'
    // Whoever wants one take gets it after the pause that ends it, and then the microphone is off.
    const pause = once ? settings!.pauseMs / 1000 : 0
    if (once && since() >= long + pause) stopped = began + (long + pause) * 1000
    const heard = once ? Number(stopped !== null) : Math.floor(since() / long + 1e-6)
    return { recordingId: id(), listening: stopped === null, speaking: stopped === null, queued: 0, processing: false, completed: heard, failure: null, settings: settings!, levelDb: -24, noiseFloorDb: -58, thresholdDb: settings!.thresholdDb, ignoredTakes: 0,
      takes: Array.from({ length: heard }, (_, nth) => ({ recordingId: `${id()}-${nth + 1}`, number: nth + 1, startSeconds: nth * long, endSeconds: (nth + 0.92) * long, cutSeconds: (nth + 1) * long, state: 'completed', failure: null, text: once ? text : null })) }
  }
  return {
    answer(command, args) {
      switch (command) {
        case 'mic_start': mode = null; return start(args)
        case 'mic_listen_start': settings = (args as { settings: ListeningSettings }).settings; mode = (args as { captureMode?: ListeningMode }).captureMode ?? 'auto'; return start(args)
        case 'mic_wave': {
          const from = read; read = Math.floor(since() * RATE)
          return Array.from({ length: read - from }, (_, nth) => {
            const at = (from + nth) / RATE, frame = Math.floor((at - (mode === 'flow' ? COUNTED_IN : 0)) / step)
            return ((mode === 'flow' || mode === 'once') && (frame < 0 || frame >= frames) ? 0 : loudness[frame % frames]!) * Math.sin(at * 1400)
          })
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
