/** How a run at the speed bag goes. Words come one at a time, and the next one is there as soon as somebody has said the one before.
 * What was said is understood while the run goes on, so each word has its mark a moment later. Nothing here knows of a screen or a
 * microphone. */

export interface Tools {
  /** So long until it begins, or null once it has. */
  count: (left: number | null) => void
  /** Puts the microphone on. */
  open: (signal: AbortSignal) => Promise<void>
  /** This word is there to be said now. */
  comes: (place: number) => void
  /** Until somebody has said something, or would rather go on, or has taken too long. Says whether there was a voice. */
  said: (signal: AbortSignal) => Promise<boolean>
  /** Puts the microphone off, and waits until all of it is understood. */
  close: (signal: AbortSignal) => Promise<void>
  /** One hit, while they speak. */
  tap: () => void
  /** Their time for it was up, and they have said nothing. */
  miss: () => void
  tick: (count: number) => void
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

const COUNTS = 3
const [COUNT_MS, SEEN_MS] = [650, 900]

export async function run(words: number, tools: Tools, signal: AbortSignal): Promise<void> {
  // It goes on while they count, so that the first word is heard from its beginning.
  const opening = tools.open(signal)
  opening.catch(() => {})
  for (let left = COUNTS; left > 0; left -= 1) { tools.count(left); tools.tick(left); await tools.wait(COUNT_MS, signal) }
  await opening
  tools.count(null)
  for (let place = 0; place < words; place += 1) {
    signal.throwIfAborted()
    tools.comes(place)
    if (await tools.said(signal)) tools.tap(); else tools.miss()
  }
  tools.comes(words)
  await tools.close(signal)
  await tools.wait(SEEN_MS, signal)
}

/** When each word came up, to know which of them something was said to. */
export interface Up { place: number; from: number }
/** So much earlier than one can tell something may have begun, in seconds. */
const EARLY = 0.25
/** The words that something can have been: the one that was up when it began, and then the one before it and the one after. */
export function candidates(ups: readonly Up[], from: number, words: number): number[] {
  const up = [...ups].reverse().find(one => one.from <= from + EARLY) ?? ups[0], next = (ups.at(-1)?.place ?? -1) + 1
  return up ? [up.place, up.place - 1, up.place + 1].filter(place => place >= 0 && place < words && place <= next) : []
}
