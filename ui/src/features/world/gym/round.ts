import type { GymLiftView, GymLineView, GymOutcome } from '../../../generated/contracts'
import { cover, firstStep, nextStep, type Load } from './load'

/** How a round at the bar goes, from one line to the next. Nothing here knows of a screen, a microphone or a voice: whoever
 * runs a round brings those along. Everybody may say their line once. Then the learner lifts each of them a few times, with
 * more of it covered each time that it went well, and always tries before they hear it again. What came of a take stays in
 * sight until they have seen enough of it. */

/** What the learner said, as it was understood. */
export interface Take { recordingId: string; text: string }

/** What stands on the card at one moment. */
export interface Scene {
  line: GymLineView
  /** Which time around it is, or null while everybody says their line first. */
  set: number | null
  /** Which of the round's lines it is. */
  nth: number
  /** Whose turn it is: whoever says the line, the learner, nobody while the bar goes up, or whoever looks at what came of it. */
  turn: 'voice' | 'learner' | 'bar' | 'look'
  /** The words that cannot be read. */
  covered: ReadonlySet<number>
  /** What became of each word, as far as it has been gone through. */
  outcomes: readonly GymOutcome[]
  /** What was understood instead, when it was nothing of the line. */
  unheard: string | null
  /** What was said, and what came of it. */
  take: Take | null
  lift: GymLiftView | null
}

export interface Tools {
  show: (scene: Scene) => void
  /** Says a line in the voice of whoever said it, to its end. */
  say: (line: GymLineView, signal: AbortSignal) => Promise<void>
  /** Waits for the learner to say it, with so many of its words covered. Null if they would rather go on. */
  take: (line: GymLineView, covered: number, signal: AbortSignal) => Promise<Take | null>
  lift: (line: GymLineView, set: number, covered: number, take: Take) => Promise<GymLiftView>
  /** Waits until they have seen enough of it, and says whether they want to say it once more. */
  look: (lift: GymLiftView, signal: AbortSignal) => Promise<'again' | 'on'>
  /** So many words make so many plates. */
  load: (plates: number) => void
  plate: (nth: number, outcome: GymOutcome) => void
  light: (lamps: number) => void
  lower: () => void
  /** What a lift has paid. */
  pay: (coins: number) => void
  /** A line has had its turn, with this score or without one. */
  done: (line: GymLineView, set: number, score: number | null) => void
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

/** How long one word takes when a line is gone through: less for each of a long line. */
const wordMs = (words: number) => Math.max(90, 190 - words * 9)
const LAMP_MS = 120
/** So long it stays quiet between somebody's voice and the microphone, so that the end of the one is not in the other. */
const QUIET_MS = 220

/** The lines of a round one after the other. One can be thrown out meanwhile, and another one come in for it. */
async function each(lines: () => readonly GymLineView[], work: (line: GymLineView, nth: number) => Promise<void>): Promise<void> {
  const had = new Set<string>()
  for (;;) {
    const nth = lines().findIndex(({ itemId }) => !had.has(itemId))
    if (nth < 0) return
    const line = lines()[nth]
    had.add(line.itemId)
    await work(line, nth)
  }
}

const NOTHING = { covered: new Set<number>(), outcomes: [], unheard: null, take: null, lift: null }

/** Everybody says their line once. `signal` ends it early. */
export const warmUp = (lines: () => readonly GymLineView[], tools: Tools, signal: AbortSignal): Promise<void> =>
  each(lines, async (line, nth) => {
    signal.throwIfAborted()
    tools.show({ ...NOTHING, line, set: null, nth, turn: 'voice' })
    await tools.say(line, signal)
    await tools.wait(QUIET_MS, signal)
  })

/** One line at one time around, as often as somebody wants to say it. Gives its best score, or null if it was left out. */
async function lift(line: GymLineView, set: number, nth: number, step: number, lines: () => readonly GymLineView[], tools: Tools, signal: AbortSignal): Promise<number | null> {
  const covered = cover(line.words.length, step, nth + set)
  const scene = (turn: Scene['turn'], change: Partial<Scene> = {}) => tools.show({ ...NOTHING, line, set, nth, turn, covered, ...change })
  let best: number | null = null
  for (;;) {
    tools.load(line.words.length)
    scene('learner')
    let [take, came]: [Take | null, GymLiftView | null] = [null, null]
    while (!came) {
      take = await tools.take(line, covered.size, signal)
      signal.throwIfAborted()
      if (!take) break
      const heard = await tools.lift(line, set, covered.size, take)
      signal.throwIfAborted()
      // What was not heard is no mistake. It is simply said again.
      if (heard.heard) came = heard; else scene('learner', { unheard: heard.transcript, take })
    }
    // They threw it out instead, or left it.
    if (!came || !lines().some(({ itemId }) => itemId === line.itemId)) return best
    for (let word = 0; word < came.words.length; word += 1) {
      scene('bar', { outcomes: came.words.slice(0, word + 1), take, lift: came })
      tools.plate(word, came.words[word])
      await tools.wait(wordMs(came.words.length), signal)
    }
    for (let lamp = 1; lamp <= came.lamps; lamp += 1) { tools.light(lamp); await tools.wait(LAMP_MS, signal) }
    if (came.coins > 0) tools.pay(came.coins)
    best = Math.max(best ?? 0, came.score)
    scene('look', { outcomes: came.words, take, lift: came })
    const next = await tools.look(came, signal)
    signal.throwIfAborted()
    tools.lower()
    if (next === 'on') return best
    await tools.wait(QUIET_MS, signal)
  }
}

/** Every line so many times around. */
export async function lifts(lines: () => readonly GymLineView[], { load, times }: { load: Load; times: number }, tools: Tools, signal: AbortSignal): Promise<void> {
  const steps = new Map<string, number>()
  for (let set = 0; set < times; set += 1) await each(lines, async (line, nth) => {
    const step = steps.get(line.itemId) ?? firstStep(line, load), score = await lift(line, set, nth, step, lines, tools, signal)
    steps.set(line.itemId, score === null ? step : nextStep(step, score, load))
    if (lines().some(({ itemId }) => itemId === line.itemId)) tools.done(line, set, score)
  })
}
