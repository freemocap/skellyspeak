import type { BehavioralShapingPolicy, Difficulty, PaceCount, PaceEvent, PaceReport, PaceSide, PaceView, PacingAsks, PacingPreferences, PacingSide, SteerPaceInput } from '../../src/generated/contracts'
import { DIFFICULTY_LEVELS } from '../../src/generated/contracts'

/// The rule by which talks follow the learner, as far as screens need it: so many good talks in a row are a step up, so
/// many hard ones a step down, and no talk changes while it goes on. The real one is in native/src/learning/learner/pacing.

const TOP: Record<PacingSide, number> = { understanding: 4, speaking: 2 }
const ASKS: readonly PacingAsks[] = ['word', 'sentence', 'reason']
const SIDES: readonly PacingSide[] = ['understanding', 'speaking']
interface Spoken { languageId: string; varietyId: string }
interface Held { id: string; with: string | null; at: string; steps: Record<PacingSide, number>; counts: Record<PacingSide, PaceCount>; whole: boolean }
interface Known { chosen: Difficulty | null; steps: Record<PacingSide, number>; found: Record<PacingSide, boolean>; since: Record<PacingSide, number>; talks: Held[]; events: (PaceEvent | string)[] }

/** What a message showed. */
export interface Showed { turnId: string; conversationId: string; said: string; to: string; lookedUp?: number; translated?: boolean; lost?: boolean; unclear?: boolean; whole?: boolean; given?: boolean }

export function createPaceStandIn({ difficulty: policy }: Pick<BehavioralShapingPolicy, 'difficulty'>, now: () => string) {
  const known = new Map<string, Known>()
  let own: PacingPreferences | undefined
  const of = ({ languageId, varietyId }: Spoken): Known => {
    const key = `${languageId}/${varietyId}`
    const there = known.get(key) ?? { chosen: null, steps: { understanding: 0, speaking: 0 }, found: { understanding: false, speaking: false }, since: { understanding: 0, speaking: 0 }, talks: [], events: [] }
    known.set(key, there)
    return there
  }
  const numbers = () => { const speed = own?.speed ?? 'normal', { good_talks, hard_talks } = policy.speeds[speed]; return { speed, goodTalks: good_talks, hardTalks: hard_talks } }
  /** Where somebody stands after all the talks so far, and how many good ones there were in a row. */
  const stands = ({ steps, found, since, talks }: Known, side: PacingSide): { step: number; well: number } => {
    let well = 0, badly = 0, whole = false
    for (const { steps: at, counts, whole: full } of talks.slice(since[side])) {
      const { good, helped, hard } = counts[side]
      if (at[side] !== steps[side]) continue
      if (hard >= 2 && hard > good) { badly += 1; well = 0 } else if (hard === 0 && good >= 2 && good >= helped) { well += 1; badly = 0; whole = full }
    }
    const step = steps[side], { goodTalks, hardTalks } = numbers()
    if (step < TOP[side] && (well >= goodTalks || (well > 0 && whole && !found[side]))) return { step: step + 1, well: 0 }
    return badly >= hardTalks ? { step: Math.max(0, step - 1), well: 0 } : { step, well: step < TOP[side] ? well : 0 }
  }
  const move = (there: Known, side: PacingSide, to: number, chosen: boolean) => {
    if (to === there.steps[side] && !chosen) return
    if (to !== there.steps[side]) there.events.unshift({ kind: 'step', side, from: there.steps[side], to, chosen, at: now() })
    there.steps[side] = to; there.since[side] = there.talks.length; there.found[side] ||= chosen
    if (chosen) for (const talk of there.talks) talk.steps[side] = to
  }
  const view = (spoken: Spoken): PaceView => {
    const there = of(spoken)
    const side = (side: PacingSide): PaceSide => { const { step, well } = stands(there, side); return { step, goodTalks: well, enough: numbers().goodTalks, finding: !there.found[side] } }
    return { languageId: spoken.languageId, varietyId: spoken.varietyId, follows: there.chosen === null, chosen: there.chosen, understanding: side('understanding'), speaking: side('speaking') }
  }
  return {
    /** What the messages of a talk are held at, or whoever is met next. */
    now(spoken: Spoken, conversationId?: string): { level: Difficulty; asks: PacingAsks } {
      const there = of(spoken), { chosen } = there
      if (chosen) return { level: chosen, asks: chosen === 'absolute_zero' ? 'word' : chosen === 'beginner' ? 'sentence' : 'reason' }
      const held = there.talks.find(({ id }) => id === conversationId)?.steps
      return { level: DIFFICULTY_LEVELS[held?.understanding ?? stands(there, 'understanding').step], asks: ASKS[held?.speaking ?? stands(there, 'speaking').step] }
    },
    begin(spoken: Spoken, conversationId: string) {
      const there = of(spoken)
      if (there.chosen || there.talks.some(({ id }) => id === conversationId)) return
      for (const side of SIDES) move(there, side, stands(there, side).step, false)
      const none = (): PaceCount => ({ good: 0, helped: 0, hard: 0 })
      there.talks.push({ id: conversationId, with: null, at: now(), steps: { ...there.steps }, counts: { understanding: none(), speaking: none() }, whole: false })
    },
    shows(spoken: Spoken, { conversationId, to, lookedUp = 0, translated = false, lost = false, unclear = false, whole = false, given = false }: Showed) {
      const there = of(spoken), talk = there.talks.find(({ id }) => id === conversationId)
      if (there.chosen || !talk) return
      if (!there.events.includes(conversationId)) there.events.unshift(conversationId)
      Object.assign(talk, { with: to, at: now(), whole: talk.whole || whole })
      // Whatever helps counts for nothing, and never against anybody.
      if (!unclear) talk.counts.understanding[lost || translated || lookedUp > 0 ? 'helped' : 'good'] += 1
      if (!lost) talk.counts.speaking[given ? 'helped' : unclear ? 'hard' : 'good'] += 1
    },
    steer({ steer, ...spoken }: SteerPaceInput) {
      const there = of(spoken)
      if (steer.kind === 'follow') there.chosen = null
      else if (steer.kind === 'place') move(there, steer.side, steer.step, true)
      else if (there.chosen !== steer.level) {
        const step = DIFFICULTY_LEVELS.indexOf(steer.level)
        move(there, 'understanding', step, true); move(there, 'speaking', Math.min(step, TOP.speaking), true)
        there.chosen = steer.level
      }
    },
    setNumbers(next: PacingPreferences | undefined) { own = next },
    view,
    report(spoken: Spoken): PaceReport {
      const others = [...known.keys()].map(key => key.split('/')).map(([languageId, varietyId]) => ({ languageId, varietyId })).filter(other => other.languageId !== spoken.languageId || other.varietyId !== spoken.varietyId)
      const there = of(spoken)
      return {
        sessionId: 'session', pace: view(spoken), others: others.filter(other => of(other).events.length > 0).map(view), numbers: numbers(), judged: true,
        events: there.events.map(event => { if (typeof event !== 'string') return event; const { id, with: who, at, counts } = there.talks.find(({ id }) => id === event)!; return { kind: 'talk', conversationId: id, with: who, at, understanding: { ...counts.understanding }, speaking: { ...counts.speaking } } }),
        talk: DIFFICULTY_LEVELS.map(level => `How to talk at ${level}.`), ask: ASKS.map(asks => `How to ask for a ${asks}.`),
      }
    },
  }
}
export type PaceStandIn = ReturnType<typeof createPaceStandIn>
