import type { StorageKind, StorageReport, TurnTiming } from '../../src/generated/contracts'

/** A save after some evenings of talking. */
const SIZES: Record<StorageKind, number> = { speech: 69_100_000, aiRecords: 61_400_000, recordings: 31_800_000, talks: 5_300_000, dictionary: 5_100_000, indexes: 9_800_000, free: 4_200_000, progress: 640_000, world: 310_000, settings: 60_000, structure: 90_000 }
const LIMITED: StorageKind[] = ['speech', 'aiRecords', 'recordings']
export const STORAGE: StorageReport = {
  bytes: Object.values(SIZES).reduce((sum, bytes) => sum + bytes, 0), logBytes: 2_100_000, practiceAudioBytes: 7_400_000, updateCopiesBytes: 104_800_000, syncBytes: 0,
  shares: Object.entries(SIZES).map(([kind, bytes]) => ({ kind: kind as StorageKind, bytes, items: 1, renewable: false, limitBytes: LIMITED.includes(kind as StorageKind) ? 268_435_456 : null })),
}

/** The last messages: what was heard of them, the answer and its voice, in milliseconds. */
const WAITS: [number | null, number, number | null][] = [[640, 1480, 2620], [580, 1710, 2840], [null, 1390, 2510], [710, 2210, 3390], [600, 1520, null]]
export const TIMINGS: TurnTiming[] = WAITS.map(([understoodAfterMs, firstWords, firstSound], at) => ({
  turnId: `timed-${at}`, conversationId: 'timed', atMs: Date.UTC(2026, 11, 27, 18, 4 + at * 2), understoodAfterMs, sentAfterMs: understoodAfterMs === null ? null : understoodAfterMs + 15,
  saved: 6, firstRequest: 120, firstWords, answered: firstWords + 180, speechRequest: firstWords + 50, firstSound,
  recordedAfterMs: understoodAfterMs === null ? null : 90, handedOver: firstWords + 190, handedOverBytes: 420, received: firstWords + 210, voiceAsked: firstWords + 215,
  soundHandedOver: firstSound && firstSound + 10, soundHandedOverBytes: firstSound && 48_000, playing: firstSound && firstSound + 160,
}))
