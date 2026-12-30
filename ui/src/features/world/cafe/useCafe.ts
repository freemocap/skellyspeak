import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { CafeGuestView, CafeItem, CafeResultView, CafeSaidView, CafeShiftView, CafeView, ReadingResult, VillageView } from '../../../generated/contracts'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { finishCafeShift, getCafe, sayCafeOrder, serveCafeGuest, startCafeShift } from '../../../platform/ipc/cafe'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { readSelection } from '../../../platform/ipc/reading'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { BACK_MS, ended, gone, left, orGone, under, useInsist, wait, type Presence } from '../going'
import type { useTakes } from '../gym/useTakes'
import { NOBODY, openCounter, type Counter, type Scene, type Tools } from './counter'
import { createGameClock } from './game-clock'
import type { CafeStage } from './stage'
import { kept, whose } from './tray'

/** What somebody sees of the café: the menu before a shift, the shift itself, or what came of it. */
export type Phase = 'door' | 'getting' | 'open' | 'paying' | 'over'
/** What somebody has ordered in a shift, and how often they were brought something else. */
export interface Ordered { guest: CafeGuestView; misses: number; served: boolean }
/** Somebody says an order back, and what came of it. */
export interface Saying { nth: number; heard: CafeSaidView | null }

/** As much as his tray holds. */
export const HOLDS = 9
/** How long Skelly shows what he makes of it, and how long it is there to read that he was understood. */
const [GLAD_MS, SORRY_MS, READ_MS] = [900, 1000, 1200]
/** After so long a pause an order that is said back is over. */
const PAUSE_MS = 1200

const items = (tray: readonly string[]): CafeItem[] => {
  const all = new Map<string, number>()
  for (const good of tray) all.set(good, (all.get(good) ?? 0) + 1)
  return [...all].map(([good, count]) => ({ good, count }))
}

/** Runs shifts behind the counter of a village's café: has guests come and speak, takes what they are brought to the core,
 * and ends the shift. Leaving at any time ends it as well, and whoever was served by then has paid. */
export function useCafe({ village, active, present, stage, takes, words, step, onPaid }: {
  village: VillageView
  active: boolean
  present: Presence
  stage: RefObject<CafeStage | null>
  takes: ReturnType<typeof useTakes>
  /** What guests say is there to read. */
  words: boolean
  /** How long their orders are, from the first step on, or null for whatever suits the learner. */
  step: number | null
  /** Somebody at this place has paid so much. */
  onPaid: (coins: number, seat: number) => void
}) {
  const settings = useSettingsStore(state => state.settings)
  const { trouble, setTrouble, insist } = useInsist('Café')
  const [view, setView] = useState<CafeView | null>(null)
  const [phase, setPhase] = useState<Phase>('door')
  const [shift, setShift] = useState<CafeShiftView | null>(null)
  const [scene, setScene] = useState<Scene>(NOBODY)
  const [tray, setTray] = useState<readonly string[]>([])
  const [result, setResult] = useState<CafeResultView | null>(null)
  const [saying, setSaying] = useState<Saying | null>(null)
  /** Everybody who was brought something in this shift. */
  const [ordered, setOrdered] = useState<readonly Ordered[]>([])
  /** Who has given a tip already. */
  const [tipped, setTipped] = useState<ReadonlySet<number>>(new Set())
  /** Why a voice could not be heard. What guests say can be read then, and the shift goes on. */
  const [mute, setMute] = useState<unknown>(null)

  const run = useRef<AbortController | null>(null)
  const counter = useRef<Counter | null>(null)
  const [clock] = useState(createGameClock)
  const voices = useRef(new Map<number, Promise<ReadingResult | null>>())
  /** Ends a shift that the core has ended already. */
  const early = useRef<() => void>(() => {})
  const latest = useRef({ settings, onPaid, takes, words, tray, scene, shift, mute, saying })
  latest.current = { settings, onPaid, takes, words, tray, scene, shift, mute, saying }
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  const session = () => {
    const { snapshot } = useWorldStore.getState()
    if (!snapshot) throw new Error('There is no village yet.')
    return snapshot.sessionId
  }
  const loud = () => {
    const { settings: heard } = latest.current
    return { rate: voiceSpeed(heard, village.languageId), volume: (heard?.master_volume ?? 100) * (heard?.voice_volume ?? 100) / 10000 }
  }

  const look = useCallback(() => {
    setTrouble(null)
    getCafe(village.id).then(setView, (error: unknown) => { noteFault('Café', error); setTrouble({ error, retry: look }) })
  }, [village.id, setTrouble])
  useEffect(look, [look])
  useEffect(() => () => { run.current?.abort(gone()) }, [])

  const asks = useCallback((text: string) => ({ language: village.languageId, variety: village.varietyId, explanation, explanationVariety, text, aid: 'speech' as const }), [explanation, explanationVariety, village.languageId, village.varietyId])
  /** The voice of somebody who will say this. It is asked for once, unless that has failed. */
  const voiceOf = useCallback((guest: CafeGuestView, signal: AbortSignal) => {
    const known = voices.current.get(guest.nth)
    if (known) return known
    const asked = readSelection({ ...asks(guest.text), voice: guest.who.voice }, signal).catch((error: unknown) => {
      voices.current.delete(guest.nth)
      if (left(error)) return null
      noteFault('Café voice', error)
      setMute(error)
      return null
    })
    voices.current.set(guest.nth, asked)
    return asked
  }, [asks])

  const say = useCallback(async (guest: CafeGuestView, signal: AbortSignal) => {
    const shiftSignal = run.current?.signal ?? signal
    try {
      const voice = await orGone(voiceOf(guest, shiftSignal), signal)
      await present.back(signal)
      while (microphoneHeld()) await wait(30, signal)
      const { rate, volume } = loud()
      if (!voice?.audioBase64) { await wait(900, signal); return }
      await replaySelectionAudio(voice.audioBase64, signal, () => {}, rate, volume, { sourceText: guest.text }, voice.audioAlignment)
      setMute(null)
    } catch (error) {
      if (left(error)) throw error
      noteFault('Café voice', error)
      setMute(error)
    }
  }, [present, voiceOf])

  /** What Skelly does for a moment, before he goes on with what he was doing. */
  const act = useRef(0)
  const does = useCallback((doing: 'glad' | 'sorry' | 'gives', ms: number) => {
    const own = ++act.current
    stage.current?.does(doing)
    setTimeout(() => { if (act.current === own) stage.current?.does('waits') }, ms)
  }, [stage])
  const carry = useCallback((next: readonly string[]) => { setTray(next); latest.current.tray = next; stage.current?.carry(next) }, [stage])

  const begin = useCallback(async (rush: boolean) => {
    run.current?.abort(gone())
    const own = new AbortController(), { signal } = own
    run.current = own
    voices.current.clear()
    setPhase('getting'); setResult(null); setScene(NOBODY); latest.current.scene = NOBODY; setSaying(null); setTipped(new Set()); setOrdered([]); setMute(null); setTrouble(null); carry([])
    try {
      const started = await insist(() => startCafeShift(session(), { villageId: village.id, rush, step, explanation, explanationVariety }), signal)
      signal.throwIfAborted()
      setShift(started); latest.current.shift = started
      setPhase('open')
      let here = 0
      const tools: Tools = {
        show: next => {
          if (signal.aborted) return
          if (next.standing.length > here) playEffect({ kind: 'shop bell' })
          here = next.standing.length
          setScene(next); latest.current.scene = next
          stage.current?.show(next)
        },
        ready: async guest => { await voiceOf(guest, signal) },
        // Nobody begins to speak to somebody who reads, and nobody goes away.
        arrive: async ({ nth }) => { await stage.current?.arrived(nth); await clock.wait(0, signal) },
        say,
        serve: (guest, brought) => insist(() => serveCafeGuest(session(), {
          shiftId: started.id, nth: guest.nth, tray: [...brought],
          read: latest.current.words || latest.current.mute !== null || Boolean(latest.current.scene.standing.find(one => one.guest.nth === guest.nth)?.misses),
        }), signal),
        pay: (coins, seat) => latest.current.onPaid(coins, seat),
        wait: clock.wait,
        now: clock.now,
      }
      const serving = under(signal), open = openCounter(started, () => stage.current?.seats(started.atOnce) ?? started.atOnce, tools, serving.signal)
      counter.current = open
      await Promise.race([open.over, new Promise<void>(done => { early.current = () => { done(); serving.abort(gone()) } })])
      counter.current = null
      setPhase('paying'); setSaying(null)
      latest.current.takes.skip()
      const done = await insist(() => useWorldStore.getState().elsewhere(id => finishCafeShift(id, started.id)), signal)
      signal.throwIfAborted()
      carry([])
      setResult(done); setView(done.cafe); setPhase('over')
      if (done.served > 0) stage.current?.does('glad')
    } catch (error) {
      if (signal.aborted) return
      reportFault('Café', error)
      setTrouble({ error, retry: () => void begin(rush) })
    }
  }, [carry, clock, explanation, explanationVariety, insist, say, setTrouble, stage, step, village.id, voiceOf])

  /** Ends the shift wherever it is. Whoever leaves does not wait for what it comes to. */
  const leave = useCallback(() => {
    const going = run.current && !run.current.signal.aborted && shift && !result ? shift.id : null
    run.current?.abort(gone())
    takes.close()
    if (going) useWorldStore.getState().elsewhere(id => finishCafeShift(id, going)).catch((error: unknown) => reportFault('Café', error))
  }, [result, shift, takes])

  const put = useCallback((good: string) => {
    const { tray: now } = latest.current
    if (now.length >= HOLDS) return
    playEffect({ kind: 'cup' })
    carry([...now, good])
  }, [carry])
  const back = useCallback(() => { const { tray: now } = latest.current; if (now.length > 0) { playEffect({ kind: 'close' }); carry(now.slice(0, -1)) } }, [carry])

  /** Hands the tray to somebody, or to whoever it is for. */
  const hand = useCallback(async (nth?: number) => {
    const { tray: brought, scene: now } = latest.current, to = nth ?? whose(brought, now.standing), guest = now.standing.find(one => one.guest.nth === to)?.guest
    if (to === undefined || !guest || brought.length === 0 || !counter.current) return
    stage.current?.does('gives')
    const right = await counter.current.hand(to, items(brought)).catch((error: unknown) => { if (ended(error)) early.current(); else if (!left(error)) throw error; return null })
    if (right === null) { stage.current?.does('waits'); return }
    setOrdered(known => { const before = known.find(one => one.guest.nth === to) ?? { guest, misses: 0, served: false }; return [...known.filter(one => one.guest.nth !== to), { ...before, misses: before.misses + (right ? 0 : 1), served: right }] })
    if (right) {
      carry([]); does('glad', GLAD_MS)
      // Whoever has what they wanted does not wait for it to be said back. What was said already is still understood, and brings its tip.
      if (latest.current.saying?.nth === to) { setSaying(null); if (!latest.current.takes.mic.transcribing) latest.current.takes.skip() }
    } else { playEffect({ kind: 'thud' }); does('sorry', SORRY_MS); carry(kept(brought, guest.wants)) }
  }, [carry, does, stage])
  const again = useCallback((nth: number) => counter.current?.again(nth), [])

  /** Says an order back, as waiters do. Nobody else says anything meanwhile. */
  const sayBack = useCallback(async (guest: CafeGuestView) => {
    const signal = run.current?.signal, { shift: open } = latest.current
    if (!signal || !open || !guest.itemId || !counter.current) return
    const itemId = guest.itemId
    counter.current.hush(true)
    setSaying({ nth: guest.nth, heard: null })
    try {
      await insist(() => enterDrillVisit(open.sessionId, itemId), signal)
      const take = await latest.current.takes.take({ itemId, pauseMs: PAUSE_MS }, signal)
      if (!take) { setSaying(null); return }
      const heard = await insist(() => sayCafeOrder(session(), { shiftId: open.id, nth: guest.nth, recordingId: take.recordingId }), signal)
      signal.throwIfAborted()
      setSaying(known => known?.nth === guest.nth ? { nth: guest.nth, heard } : known)
      if (heard.understood) {
        does('glad', GLAD_MS)
        setTipped(known => new Set([...known, guest.nth]))
        const seat = latest.current.scene.standing.find(one => one.guest.nth === guest.nth)?.seat
        if (heard.coins > 0 && seat !== undefined) latest.current.onPaid(heard.coins, seat)
        counter.current?.hush(false)
        await clock.wait(READ_MS, signal)
        setSaying(known => known?.nth === guest.nth && known.heard === heard ? null : known)
      } else playEffect({ kind: 'thud' })
    } catch (error) { if (ended(error)) early.current(); else if (!left(error)) throw error } finally { counter.current?.hush(false) }
  }, [clock, does, insist])
  /** The recorder is put away again. */
  const quiet = useCallback(() => { latest.current.takes.skip(); setSaying(null); counter.current?.hush(false) }, [])

  /** The card of a word is open, or closed again. The café stands still for that long, and for as long as somebody is somewhere else. */
  const reads = useCallback((open: boolean) => { present.reads(open); clock.hold(!present.here()) }, [clock, present])
  useEffect(() => { const timer = setInterval(() => clock.hold(!present.here()), BACK_MS); return () => clearInterval(timer) }, [clock, present])
  // Nobody goes on talking behind another page, nor to somebody who was saying something back when they left.
  useEffect(() => { if (!active) counter.current?.hush(true); else if (latest.current.saying === null) counter.current?.hush(false) }, [active])

  return useMemo(() => ({ view, phase, shift, scene, tray, result, ordered, saying, tipped, trouble, mute, begin, leave, put, back, hand, again, sayBack, quiet, reads }),
    [view, phase, shift, scene, tray, result, ordered, saying, tipped, trouble, mute, begin, leave, put, back, hand, again, sayBack, quiet, reads])
}
