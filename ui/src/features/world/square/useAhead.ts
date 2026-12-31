import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { PrepareSquareRoundInput, SquareRoundView, VillageView } from '../../../generated/contracts'
import { noteFault } from '../../../platform/diagnostics/faults'
import { prepareSquareRound } from '../../../platform/ipc/square'
import type { useSounds } from '../lines/useSounds'
import { worldSession } from '../session'

/** Whoever moves the slider may go on with that. Another round is only written once it has rested for so long. */
const RESTS_MS = 500
/** So many voices of a round are there before it begins. */
const VOICES = 2

interface Ahead { wish: string; round: Promise<SquareRoundView>; there: boolean }

/** The round that comes next. What is said in it is written and checked before anybody hears it, and that takes some seconds. So it is
 * asked for as soon as somebody could want one, and again when they want it easier or harder. */
export function useAhead({ village, challenge, explanation, explanationVariety, wanted, sounds }: {
  village: VillageView
  /** How hard it is to be, or null for as long as that goes by itself. */
  challenge: number | null
  explanation: string
  explanationVariety: string | null
  /** Somebody stands where they can begin one. */
  wanted: boolean
  sounds: ReturnType<typeof useSounds>
}) {
  const ahead = useRef<Ahead | null>(null), before = useRef<string | null>(null)
  const input = useMemo((): PrepareSquareRoundInput => ({ villageId: village.id, challenge, explanation, explanationVariety }), [village.id, challenge, explanation, explanationVariety]), wish = JSON.stringify(input)

  const write = useCallback((): Ahead => {
    const own: Ahead = { wish, there: false, round: prepareSquareRound(worldSession(), input) }
    ahead.current = own
    own.round.then(({ calls, varietyId }) => {
      own.there = true
      if (ahead.current === own) for (const { text, who } of calls.slice(0, VOICES)) sounds.readAloud(text, varietyId, who.voice).catch(() => {})
    }, (error: unknown) => {
      // Whoever waits for it hears of that. Before that it is tried once more as soon as somebody wants to begin.
      if (ahead.current !== own) return
      ahead.current = null
      noteFault('Square', error)
    })
    return own
  }, [input, wish, sounds])

  useEffect(() => {
    if (!wanted || ahead.current?.wish === wish) return
    const timer = setTimeout(write, before.current === null || before.current === wish ? 0 : RESTS_MS)
    before.current = wish
    return () => clearTimeout(timer)
  }, [wanted, wish, write])

  /** The round for whoever begins now: the one that was asked for, however far it is, or else a new one. It is only given away once. */
  const take = useCallback((): Promise<SquareRoundView> => {
    const { round } = ahead.current?.wish === wish ? ahead.current : write()
    ahead.current = null
    return round
  }, [wish, write])
  /** Nobody has to wait for it any more. */
  const ready = useCallback(() => ahead.current?.wish === wish && ahead.current.there, [wish])
  return useMemo(() => ({ take, ready }), [take, ready])
}
