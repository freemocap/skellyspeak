import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { CafeGuestView, CafeItem, CafeResultView, CafeSaidView, CafeShiftView, CafeView, ReadingResult, VillageView } from '../../../generated/contracts'
import { replaySelectionAudio, speakSelection } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { finishCafeShift, getCafe, sayCafeOrder, serveCafeGuest, startCafeShift } from '../../../platform/ipc/cafe'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { readSelection } from '../../../platform/ipc/reading'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { gone, left, under, useInsist, wait } from '../going'
import type { useTakes } from '../gym/useTakes'
import { NOBODY, openCounter, type Counter, type Scene, type Tools } from './counter'
import type { CafeStage } from './stage'

/** What somebody sees of the café: the menu before a shift, the shift itself, or what came of it. */
export type Phase = 'door' | 'getting' | 'open' | 'paying' | 'over'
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
export function useCafe({ village, active, stage, takes, words, onPaid }: {
  village: VillageView
  active: boolean
  stage: RefObject<CafeStage | null>
  takes: ReturnType<typeof useTakes>
  /** What guests say is there to read. */
  words: boolean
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
  /** Who has given a tip already. */
  const [tipped, setTipped] = useState<ReadonlySet<number>>(new Set())
  /** Why a voice could not be heard. What guests say can be read then, and the shift goes on. */
  const [mute, setMute] = useState<unknown>(null)

  const run = useRef<AbortController | null>(null)
  const counter = useRef<Counter | null>(null)
  const voices = useRef(new Map<number, Promise<ReadingResult | null>>())
  const latest = useRef({ settings, onPaid, takes, words, tray, scene, shift, mute })
  latest.current = { settings, onPaid, takes, words, tray, scene, shift, mute }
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
      const voice = await voiceOf(guest, shiftSignal)
      signal.throwIfAborted()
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
  }, [voiceOf])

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
    setPhase('getting'); setResult(null); setScene(NOBODY); latest.current.scene = NOBODY; setSaying(null); setTipped(new Set()); setMute(null); setTrouble(null); carry([])
    try {
      const started = await insist(() => startCafeShift(session(), { villageId: village.id, rush, explanation, explanationVariety }), signal)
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
        arrive: async ({ nth }) => { await stage.current?.arrived(nth) },
        say,
        serve: (guest, brought) => insist(() => serveCafeGuest(session(), {
          shiftId: started.id, nth: guest.nth, tray: [...brought],
          read: latest.current.words || latest.current.mute !== null || Boolean(latest.current.scene.standing.find(one => one.guest.nth === guest.nth)?.misses),
        }), signal),
        pay: (coins, seat) => latest.current.onPaid(coins, seat),
        wait,
        now: () => performance.now(),
      }
      const open = openCounter(started, () => stage.current?.seats(started.atOnce) ?? started.atOnce, tools, signal)
      counter.current = open
      await open.over
      counter.current = null
      setPhase('paying'); setSaying(null)
      latest.current.takes.close()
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
  }, [carry, explanation, explanationVariety, insist, say, setTrouble, stage, village.id, voiceOf])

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

  /** Hands the tray to somebody, or to whoever has waited longest. */
  const hand = useCallback(async (nth?: number) => {
    const { tray: brought, scene: now } = latest.current, to = nth ?? now.standing.filter(({ mood }) => mood !== 'glad').sort((one, other) => one.guest.nth - other.guest.nth)[0]?.guest.nth
    if (to === undefined || brought.length === 0 || !counter.current) return
    stage.current?.does('gives')
    const right = await counter.current.hand(to, items(brought))
    if (right === null) { stage.current?.does('waits'); return }
    if (right) { carry([]); setSaying(known => known?.nth === to ? null : known); does('glad', GLAD_MS) } else { playEffect({ kind: 'thud' }); does('sorry', SORRY_MS) }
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
      const take = await latest.current.takes.take(itemId, PAUSE_MS, signal)
      if (!take) { setSaying(null); return }
      const heard = await insist(() => sayCafeOrder(session(), { shiftId: open.id, nth: guest.nth, recordingId: take.recordingId }), signal)
      signal.throwIfAborted()
      setSaying({ nth: guest.nth, heard })
      if (heard.understood) {
        does('glad', GLAD_MS)
        setTipped(known => new Set([...known, guest.nth]))
        const seat = latest.current.scene.standing.find(one => one.guest.nth === guest.nth)?.seat
        if (heard.coins > 0 && seat !== undefined) latest.current.onPaid(heard.coins, seat)
        counter.current?.hush(false)
        await wait(READ_MS, signal)
        setSaying(known => known?.nth === guest.nth && known.heard === heard ? null : known)
      } else playEffect({ kind: 'thud' })
    } catch (error) { if (!left(error)) throw error } finally { counter.current?.hush(false) }
  }, [does, insist])
  /** The recorder is put away again. */
  const quiet = useCallback(() => { latest.current.takes.skip(); setSaying(null); counter.current?.hush(false) }, [])

  /** What something on the menu is called, in the voice of the app. */
  const call = useRef<AbortController | null>(null)
  const name = useCallback((text: string) => {
    call.current?.abort()
    const own = under(run.current?.signal.aborted === false ? run.current.signal : new AbortController().signal), { rate, volume } = loud()
    call.current = own
    speakSelection(asks(text), own.signal, () => {}, rate, volume).then(() => setMute(null), (error: unknown) => { if (!left(error)) { noteFault('Café voice', error); setMute(error) } })
  }, [asks])
  useEffect(() => () => call.current?.abort(), [])

  // Nobody is recorded behind another page, and nobody goes on talking there.
  useEffect(() => { if (!active) { latest.current.takes.close(); call.current?.abort(); counter.current?.hush(true) } else counter.current?.hush(false) }, [active])

  return useMemo(() => ({ view, phase, shift, scene, tray, result, saying, tipped, trouble, mute, begin, leave, put, back, hand, again, sayBack, quiet, name }),
    [view, phase, shift, scene, tray, result, saying, tipped, trouble, mute, begin, leave, put, back, hand, again, sayBack, quiet, name])
}
