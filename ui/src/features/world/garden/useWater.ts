import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'
import type { GardenPlantView, GardenRoundView, GardenWateredView } from '../../../generated/contracts'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { waterGardenPlant } from '../../../platform/ipc/garden'
import { wait, type Presence } from '../going'
import type { useLook } from '../gym/useLook'
import type { useTakes } from '../gym/useTakes'
import { worldSession } from '../session'
import type { GardenStage } from './stage'

/** One plant at one moment. */
export interface Pot {
  nth: number
  plant: GardenPlantView
  /** Somebody says it, it is the learner's turn, or they look at what came of it. */
  turn: 'voice' | 'learner' | 'look'
  /** The word is not there to read, as long as nobody asks for it. */
  hidden: boolean
  take: { recordingId: string } | null
  came: GardenWateredView | null
  /** What was understood instead, when it was nothing of the word. */
  unheard: string | null
  /** How far it has grown by now, and whether it has just done so. */
  step: number
  grew: boolean
}
/** So long there is to look at a word that was right, and at one that was not, before the next one comes. */
const [WELL_MS, NOT_WELL_MS, WELL] = [3200, 6000, 80]
const [QUIET_MS, PAUSE_MS] = [220, 700]
/** One plant that has its turn. One that is new has two of them: it is told first, and asked for later. */
interface Turn { plant: GardenPlantView; nth: number; teaches: boolean; later: boolean }

/** Waters the plants, calmly. What a word means is there, and whoever knows it says it. One that is new is said to them first, and is
 * there to read, and comes once more at the end without that: only what somebody knows by themselves lets it grow, and then it does at
 * once. Right after they have said it they hear it as well, so that the one can be held against the other. They come one after the other,
 * and whoever would rather have another one next takes that. */
export function useWater({ stage, present, takes, look, insist, say, onPaid }: {
  stage: RefObject<GardenStage | null>
  present: Presence
  takes: ReturnType<typeof useTakes>
  look: ReturnType<typeof useLook>
  insist: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>
  /** Says its word, whatever comes of that. */
  say: (plant: GardenPlantView, signal: AbortSignal) => Promise<unknown>
  onPaid: (coins: number) => void
}) {
  const [pot, setPot] = useState<Pot | null>(null)
  /** The score of every plant that has had its turn, or null for one that was left out. */
  const [scores, setScores] = useState<readonly (number | null)[]>([])
  /** So many turns there are in all of the round. */
  const [all, setAll] = useState(0)
  /** A butterfly has come for each word that was said well. */
  const [guests, setGuests] = useState(0)
  const helped = useRef(false)
  /** The one that has its turn, those that still wait for theirs, and the one that somebody would rather have next. */
  const queue = useRef<{ now: number; waiting: readonly Turn[]; wanted: number | null }>({ now: 0, waiting: [], wanted: null })
  const latest = useRef({ takes, look, say, onPaid })
  latest.current = { takes, look, say, onPaid }

  const play = useCallback(async ({ id, sessionId, plants }: GardenRoundView, signal: AbortSignal) => {
    setScores([]); setGuests(0)
    const speak = async (plant: GardenPlantView) => { await latest.current.say(plant, signal); signal.throwIfAborted() }
    /** A moment of quiet. Nothing goes on after it where nobody is. */
    const quiet = async () => { await wait(QUIET_MS, signal); await present.back(signal) }
    const isTaught = ({ isNew, step }: GardenPlantView) => isNew || step === 0
    const first = plants.map((plant, nth): Turn => ({ plant, nth, teaches: isTaught(plant), later: false }))
    let waiting = [...first, ...first.filter(({ teaches }) => teaches).map((turn): Turn => ({ ...turn, teaches: false, later: true }))]
    const steps = plants.map(({ step }) => step), wants = () => queue.current.wanted
    setAll(waiting.length)
    while (waiting.length > 0) {
      const turn = waiting.find(({ nth }) => nth === wants()) ?? waiting[0], { plant, nth, teaches } = turn
      waiting = waiting.filter(one => one !== turn)
      queue.current = { now: nth, waiting, wanted: null }
      const scene = { nth, plant, hidden: !teaches, take: null, came: null, unheard: null, step: steps[nth], grew: false }
      helped.current = teaches
      stage.current?.pots(plants.map(({ id: seed }, at) => ({ seed, step: steps[at] })), nth)
      if (teaches) { setPot({ ...scene, turn: 'voice' }); await quiet(); await speak(plant); await quiet() }
      let [best, visited]: [number | null, boolean] = [null, false]
      while (wants() === null) {
        setPot({ ...scene, step: steps[nth], hidden: !teaches && !helped.current, turn: 'learner' })
        let [take, came]: [{ recordingId: string } | null, GardenWateredView | null] = [null, null]
        while (!came) {
          const { itemId } = plant
          if (!itemId) throw new Error('There is nothing that a recording could belong to.')
          await insist(() => enterDrillVisit(sessionId, itemId), signal)
          take = await latest.current.takes.take({ itemId, pauseMs: PAUSE_MS }, signal)
          if (!take) break
          const { recordingId } = take, heard = await insist(() => waterGardenPlant(worldSession(), { roundId: id, plant: plant.id, recordingId, helped: helped.current }), signal)
          signal.throwIfAborted()
          if (heard.heard) came = heard; else setPot({ ...scene, hidden: !helped.current, turn: 'learner', take, unheard: heard.transcript })
        }
        signal.throwIfAborted()
        if (!came) break
        best = Math.max(best ?? 0, came.score)
        const grew = came.grows && steps[nth] === plant.step, said: Pot = { ...scene, hidden: false, turn: 'look', take, came, step: steps[nth] }
        setPot(said)
        playEffect({ kind: 'drip' })
        void stage.current?.pour(came.score / 100)
        if (came.coins > 0) latest.current.onPaid(came.coins)
        const welcome = came.score >= WELL && !visited
        /** The right voice, and once that is over the plant shoots up, and whoever has said it well has a visitor. */
        const shows = async () => {
          await quiet()
          await speak(plant)
          if (grew) { steps[nth] += 1; setPot({ ...said, step: steps[nth], grew }); playEffect({ kind: 'bloom' }); void stage.current?.grow(nth, steps[nth]) }
          if (welcome) { visited = true; setGuests(many => many + 1); stage.current?.visits(nth) }
        }
        // Whoever has seen enough goes on at once, also in the middle of that.
        const shown = shows()
        shown.catch(() => {})
        const next = await latest.current.look.look(signal, came.score >= WELL ? WELL_MS : NOT_WELL_MS, shown)
        await shown
        if (next === 'on') break
        // Now they have just heard it.
        helped.current = true
      }
      // Another one goes first, so this one comes again: a new one before anything is asked for without help.
      if (best === null && wants() !== null) { waiting = [...waiting, turn].sort((one, other) => Number(one.later) - Number(other.later)); continue }
      const came = best
      setScores(all => [...all, came])
    }
    setPot(null)
    return { freed: 0, chain: 0, eaten: [] }
  }, [insist, present, stage])

  /** Somebody wants to read the word, or has heard it: then it is no longer known by heart. */
  const help = useCallback(() => { helped.current = true; setPot(known => known && { ...known, hidden: false }) }, [])
  /** Somebody would rather water this one next. Nothing comes of that where it has had its turn already. */
  const turnTo = useCallback((nth: number) => {
    const { now, waiting } = queue.current
    if (nth === now || !waiting.some(turn => turn.nth === nth)) return false
    queue.current.wanted = nth
    latest.current.takes.skip(); latest.current.look.choose('on')
    return true
  }, [])
  return useMemo(() => ({ pot, scores, all, guests, play, help, turnTo }), [pot, scores, all, guests, play, help, turnTo])
}
