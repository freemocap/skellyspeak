import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GymBoutResultView, GymBoutView, GymPick, GymStation, GymView, VillageView } from '../../../generated/contracts'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { finishGymBout, getGymPicks, startGymBout } from '../../../platform/ipc/gym'
import { useWorldStore } from '../../../state/world/world'
import { ended, gone, useInsist, type Trouble } from '../going'
import { worldSession } from '../session'
import type { Choices } from './choices'

/** What somebody sees at either bag: the way in, what is being got ready, the bout itself, or what came of it. */
export type BoutPhase = 'door' | 'getting' | 'fighting' | 'paying' | 'over'

/** What there is to box with of one kind, and which of it has been picked: the first ones, until somebody wants others. */
export function usePicks({ village, station, kind, challenge, many, explanation, explanationVariety }: { village: VillageView; station: GymStation; kind: Choices['kind']; /** How hard they are to be, or null for whatever suits them. */ challenge: number | null; many: number; explanation: string; explanationVariety: string | null }) {
  const [found, setFound] = useState<{ kind: Choices['kind']; picks: readonly GymPick[] } | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [picked, setPicked] = useState<readonly number[]>([])
  const look = useCallback(() => {
    let current = true
    setTrouble(null)
    getGymPicks({ villageId: village.id, station, kind, challenge, explanation, explanationVariety }).then(({ picks }) => {
      if (!current) return
      setFound({ kind, picks }); setPicked(picks.slice(0, many).map((_, nth) => nth))
    }, (error: unknown) => { if (current) { noteFault('Gym', error); setTrouble({ error, retry: look }) } })
    return () => { current = false }
  }, [village.id, station, kind, challenge, many, explanation, explanationVariety])
  useEffect(look, [look])
  const picks = found?.kind === kind ? found.picks : null
  /** Something else for one place. What stands somewhere else already changes places with it. */
  const swap = useCallback((place: number, pick: number) => setPicked(known => known.map((other, nth) => nth === place ? pick : other === pick ? known[place] : other)), [])
  /** Others for all places, as far as there are any. */
  const deal = useCallback(() => setPicked(known => {
    const all = found?.picks.length ?? 0, rest = Array.from({ length: all }, (_, nth) => nth).filter(nth => !known.includes(nth))
    const from = [...rest, ...known], start = rest.length === 0 ? 1 : 0
    return known.map((_, nth) => from[(start + nth) % from.length])
  }), [found])
  return useMemo(() => ({ picks, picked, swap, deal, trouble }), [picks, picked, swap, deal, trouble])
}

/** Begins and ends bouts at one of the two bags. How one goes is up to whoever plays it. Leaving at any time ends it as well, and
 * what has landed by then counts. */
export function useBout({ village, station, kind, challenge, combos = null, onView, explanation, explanationVariety }: { village: VillageView; station: GymStation; kind: Choices['kind']; challenge: number | null; /** So many combinations, where there are any. */ combos?: number | null; onView: (view: GymView) => void; explanation: string; explanationVariety: string | null }) {
  const { trouble, setTrouble, insist } = useInsist('Gym')
  const [phase, setPhase] = useState<BoutPhase>('door')
  const [open, setOpen] = useState<GymBoutView | null>(null)
  const [result, setResult] = useState<GymBoutResultView | null>(null)
  const run = useRef<AbortController | null>(null)
  const seen = useRef(onView)
  seen.current = onView
  useEffect(() => () => { run.current?.abort(gone()) }, [])

  const begin = useCallback(async (picks: readonly GymPick[], play: (bout: GymBoutView, signal: AbortSignal) => Promise<void>): Promise<void> => {
    run.current?.abort(gone())
    const own = new AbortController(), { signal } = own
    run.current = own
    setPhase('getting'); setResult(null); setOpen(null); setTrouble(null)
    try {
      const started = await insist(() => startGymBout(worldSession(), { villageId: village.id, station, kind, challenge, combos, picks: picks.map(({ text, varietyId }) => ({ text, varietyId })), explanation, explanationVariety }), signal)
      signal.throwIfAborted()
      setOpen(started); setPhase('fighting')
      await play(started, signal).catch((error: unknown) => { if (signal.aborted || !ended(error)) throw error })
      signal.throwIfAborted()
      setPhase('paying')
      const done = await insist(() => useWorldStore.getState().elsewhere(id => finishGymBout(id, started.id)), signal)
      signal.throwIfAborted()
      setResult(done); seen.current(done.gym); setPhase('over')
    } catch (error) {
      if (signal.aborted) return
      reportFault('Gym', error)
      setTrouble({ error, retry: () => void begin(picks, play) })
    }
  }, [village.id, station, kind, challenge, combos, explanation, explanationVariety, insist, setTrouble])

  /** Ends it wherever it is. Whoever leaves does not wait for what it comes to. */
  const leave = useCallback(() => {
    const going = run.current && !run.current.signal.aborted && open && !result ? open.id : null
    run.current?.abort(gone())
    if (going) useWorldStore.getState().elsewhere(id => finishGymBout(id, going)).catch((error: unknown) => reportFault('Gym', error))
  }, [open, result])
  const toHall = useCallback(() => { setPhase('door'); setResult(null); setOpen(null) }, [])
  return useMemo(() => ({ phase, bout: open, result, trouble, insist, begin, leave, toHall }), [phase, open, result, trouble, insist, begin, leave, toHall])
}
