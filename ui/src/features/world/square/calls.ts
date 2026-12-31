import type { SquareCallView, SquarePolicy, SquareRoundView } from '../../../generated/contracts'
import { gone, left, orGone, under } from '../going'
import type { SquareStage } from './scene'

/** How a round on the square goes: who is looking for whom, when somebody can be pressed, and when something is said again. Nothing in
 * here knows of a screen, a voice or the core: whoever runs a round brings those along. */

export interface Scene {
  /** How many others were pressed before each of those who were found. */
  found: readonly number[]
  /** So many in a row were found with the first press, up to now. */
  row: number
  /** Who has spoken last, and what they said. That stays here until the next one begins to speak. */
  call: SquareCallView | null
  /** The one they mean is still to be found. */
  open: boolean
  speaking: boolean
  /** Everything was said once. */
  told: boolean
  /** So many others were pressed for them. */
  misses: number
  /** They could not be heard. */
  mute: boolean
}
export const NOBODY: Scene = { found: [], row: 0, call: null, open: false, speaking: false, told: false, misses: 0, mute: false }

/** After so many others the words are there to read for everybody. */
const READS_AFTER = 2
/** Whether what was said last is there to read: always for whoever wants the words, and else where somebody needs them or is done. */
export const canRead = ({ call, open, misses, mute }: Scene, words: boolean) => call !== null && (words || !open || mute || misses >= READS_AFTER)

/** What finding them pays as things stand: more the harder the round is, less after somebody else was pressed, and a little on top for
 * whoever goes by ear and does not wait for the end. `read` is whether they have read any of it. */
export function stakeOf({ steps, coins }: SquarePolicy, challenge: number, { misses, told, mute }: Pick<Scene, 'misses' | 'told' | 'mute'>, read: boolean): number {
  if (misses > 0) return coins.later
  return steps.filter(({ from }) => from <= challenge).at(-1)!.at_once + (told || mute || read ? 0 : coins.early)
}

/** How it ended that somebody was to say something: all of it was heard, something came in between, or nobody could hear them. */
export type Said = 'whole' | 'cut' | 'mute'
/** Somebody in the crowd was pressed. */
export interface Press {
  nth: number
  person: number
  right: boolean
  /** Not everything had been said by then. */
  early: boolean
  /** How long it took from the first word on. */
  seconds: number
  /** So many in a row were found with the first press, this one among them. */
  row: number
}

export interface Tools {
  picture: Pick<SquareStage, 'gather' | 'arrive' | 'speak' | 'wrong' | 'clear' | 'wave' | 'found'>
  show: (scene: Scene) => void
  /** Gets the voice for a call, long before it is needed. */
  ready: (call: SquareCallView) => void
  /** Says what somebody is looking for, as soon as there is somebody to hear it. `begins` is told of the first sound. */
  say: (call: SquareCallView, begins: () => void, signal: AbortSignal) => Promise<Said>
  pressed: (press: Press) => void
  wait: (ms: number, signal: AbortSignal) => Promise<void>
  /** The time in milliseconds, from wherever it is counted. */
  now: () => number
}

/** So long it is quiet after somebody else was pressed, and after something came in between. */
const [WRONG_MS, BREATH_MS] = [500, 180]
/** Where nobody is pressed it is said again after so long, and so often at most. */
const [SILENCE_MS, REPEATS] = [6000, 2]
/** Until something is pressed. */
const ever = (signal: AbortSignal) => orGone(new Promise<never>(() => {}), signal)

export interface Calls {
  press: (person: number) => void
  /** Has what was said last be heard once more, at once. */
  again: () => void
  /** Another picture has taken the place of the one before, and knows of nothing yet. */
  redraw: () => void
  /** Until everybody was found. */
  readonly over: Promise<void>
}

/** `wavesAfter` is after how many others somebody gives themself away. */
export function openCalls({ people, there: first, calls }: SquareRoundView, wavesAfter: number, tools: Tools, signal: AbortSignal): Calls {
  const { picture } = tools
  let scene = NOBODY
  const change = (how: Partial<Scene>) => { scene = { ...scene, ...how }; tools.show(scene) }
  /** Everybody in the crowd, those who were pressed and are somebody else, and who stands in front of them. */
  let [there, out, asks]: [readonly number[], readonly number[], SquareCallView | null] = [first, [], null]
  /** Whether it was heard to its end, when it was begun, how often it was said again by itself, and how long it is quiet until the next time. */
  let [told, since, repeats, pause] = [false, 0, 0, 0]
  /** What goes on until something is pressed: somebody speaks, or waits. */
  let turn: AbortController | null = null
  /** What was said of somebody who has been found is heard once more. The next one waits for that. */
  let encore: Promise<unknown> = Promise.resolve()

  const quiet = () => { if (scene.speaking) { picture.speak(false); change({ speaking: false }) } }
  /** From here on somebody can be pressed for them. */
  const opens = (call: SquareCallView, how: Partial<Scene>) => {
    if (scene.call === call) { change(how); return }
    since = tools.now()
    change({ call, open: true, told: false, misses: 0, mute: false, ...how })
  }

  /** Somebody says whom they are looking for, as often as it takes, until that person was found. */
  async function ask(call: SquareCallView): Promise<void> {
    [out, told, repeats, pause] = [[], false, 0, 0]
    while (scene.call !== call || scene.open) {
      const own = turn = under(signal)
      try {
        await tools.wait(pause, own.signal)
        await orGone(encore, own.signal)
        pause = 0
        const said = await tools.say(call, () => { picture.speak(true); opens(call, { speaking: true }) }, own.signal)
        quiet()
        if (said === 'cut') { pause = BREATH_MS; continue }
        if (said === 'mute') opens(call, { mute: true }); else { told = true; change({ told }) }
        if (said === 'mute' || repeats === REPEATS) await ever(own.signal)
        await tools.wait(SILENCE_MS, own.signal)
        repeats += 1
      } catch (error) { if (signal.aborted || !left(error)) throw error } finally { own.abort(gone()); quiet() }
    }
  }

  const over = (async () => {
    const expect = (nth: number) => { for (const call of calls.slice(nth, nth + 2)) tools.ready(call) }
    expect(0)
    await orGone(picture.gather(people, there), signal)
    for (const [nth, call] of calls.entries()) {
      expect(nth)
      asks = call
      await orGone(picture.arrive(call.who), signal)
      await ask(call)
      asks = null
      if (scene.misses >= wavesAfter) picture.wave(null)
      await orGone(picture.found(call.person, call.comes), signal)
      out = []
      picture.clear()
    }
    await orGone(encore, signal)
  })()
  // Whoever leaves does not wait for it.
  over.catch(() => {})

  return {
    over,
    press(person) {
      const { call, open, misses, found, row, mute } = scene
      if (!call || !open || !there.includes(person) || out.includes(person)) return
      const right = person === call.person, early = !told && !mute, seconds = (tools.now() - since) / 1000
      if (right) {
        there = there.flatMap(one => one !== person ? [one] : call.comes === null ? [] : [call.comes])
        change({ open: false, found: [...found, misses], row: misses === 0 ? row + 1 : 0 })
      } else {
        [repeats, pause] = [0, WRONG_MS]
        out = [...out, person]
        change({ misses: misses + 1 })
      }
      turn?.abort(gone())
      tools.pressed({ nth: call.nth, person, right, early, seconds, row: scene.row })
      if (right) return
      picture.wrong(person)
      if (scene.misses === wavesAfter) picture.wave(call.person)
    },
    again() {
      if (!scene.call) return
      if (scene.open) { [repeats, pause] = [0, 0]; turn?.abort(gone()) }
      else encore = tools.say(scene.call, () => {}, signal).catch(() => {})
    },
    redraw() {
      void picture.gather(people, there).then(() => { for (const person of out) picture.wrong(person); if (scene.open && scene.misses >= wavesAfter) picture.wave(scene.call!.person) })
      if (asks) void picture.arrive(asks.who)
    },
  }
}
