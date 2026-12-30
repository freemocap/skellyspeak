import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { CONTINUOUS_RECORDING_POLICY, type GardenPlantView, type GardenRoundView, type ListeningTake } from '../../../generated/contracts'
import { playDry, playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { hearGardenWord, noteGardenCall } from '../../../platform/ipc/garden'
import { BACK_MS, ended, gone, left, under, wait, type Presence } from '../going'
import { createEar } from '../gym/ear'
import { useFlow } from '../gym/useFlow'
import { worldSession } from '../session'
import { soundsLike } from './alike'
import { startNight, type Bug, type Game, type NightEvent, type Playing } from './night'
import type { GardenStage, Shown } from './stage'

/** What stands on the back of one beetle, for whoever draws its signs. */
export interface Carried { bug: number; word: number; kind: Bug['kind'] }
/** What somebody sees of the night besides the picture. */
export interface NightView {
  carried: readonly Carried[]
  /** The word that is called, and whether the beetle that has it gives itself away. */
  called: { word: number; bug: number; helped: boolean } | null
  chain: number
  freed: number
  /** How far the night has gone, from 0 to 1, and then it is dawn. */
  part: number
  king: boolean
  dawn: boolean
  /** He looks for another stone, and nothing can be shot meanwhile. */
  reloads: boolean
}
const NOTHING: NightView = { carried: [], called: null, chain: 0, freed: 0, part: 0, king: false, dawn: false, reloads: false }
/** What came of a night: how many are free, the longest row, and the plants whose words beetles got through with. */
export interface Came { freed: number; chain: number; eaten: number[] }
/** Something that was said through the megaphone, and whose word it was. */
export interface Shouted { recordingId: string; text: string; word: number | null; over: boolean }

/** Words are short, and one follows the other. */
const PAUSE_S = 0.32
/** They come more slowly while somebody speaks, and while that is being understood: nobody loses a plant to a service. */
const [SPEAKING, HEARING] = [0.3, 0.5]
/** For so long the name of something stays on its sign, once somebody has asked for it or it is new to them. */
const NAMED_MS = 5200
/** So many of the last things that were said stay in sight. */
const KEEPS = 6
/** After so many seconds in which nobody has done or said anything it waits for them: they are somewhere else, or their microphone is off. */
const ALONE_S = 20

/** Plays one night: tells the picture what happens in it, lets it be heard, and tells the core what was known. The picture goes on by
 * itself, and `tick` is called for each of its frames. */
export function useNight({ stage, present, insist, say, onHurt }: {
  stage: RefObject<GardenStage | null>
  present: Presence
  insist: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>
  /** Says the name of a plant, one at a time. Done when it has been said, with false where nobody could be heard. */
  say: (plant: GardenPlantView) => Promise<boolean>
  /** Something could not be done. The night goes on without it. */
  onHurt: (error: unknown) => void
}) {
  const [view, setView] = useState<NightView>(NOTHING)
  const [paused, setPaused] = useState(false)
  /** It waits because nobody has done or said anything. */
  const [waits, setWaits] = useState(false)
  /** Whose names stand on their signs now. */
  const [named, setNamed] = useState<ReadonlySet<number>>(() => new Set())
  const [shouted, setShouted] = useState<readonly Shouted[]>([])
  const now = useRef<{ playing: Playing; round: GardenRoundView; signal: AbortSignal; done: () => void; eaten: Set<number>; /** It has begun, and time goes by. */ on: boolean } | null>(null)
  /** What has come of the night up to now, also of one that somebody leaves early. */
  const came = useRef<() => Came>(() => ({ freed: 0, chain: 0, eaten: [] }))
  const still = useRef(false), alone = useRef(0), empty = useRef(false), met = useRef(new Set<number>()), helped = useRef(new Map<number, number>()), hearing = useRef(0), ear = useRef(createEar(PAUSE_S))
  /** What has the microphone on. Whoever ends it puts that off, however far it is with going on. */
  const listening = useRef<AbortController | null>(null), heardOf = useRef(false)
  const latest = useRef({ say, onHurt, pause: (_: boolean) => {} })
  still.current = paused

  const name = useCallback((word: number) => {
    helped.current.set(word, performance.now() + NAMED_MS)
    setNamed(known => new Set([...known, word]))
    setTimeout(() => { if ((helped.current.get(word) ?? 0) <= performance.now()) setNamed(known => { const next = new Set(known); next.delete(word); return next }) }, NAMED_MS + 60)
  }, [])

  const show = useCallback(() => {
    const { playing: { night } } = now.current!
    const carried = night.bugs.filter(({ state }) => state === 'comes' || state === 'eats' || state === 'struck').flatMap(({ id, kind, words }) => words.map(word => ({ bug: id, word, kind })))
    setView({ carried, called: night.call && { word: night.call.word, bug: night.call.bug, helped: night.call.helped }, chain: night.chain, freed: night.freed, part: Math.min(1, night.time / night.length), king: night.phase === 'king', dawn: night.phase === 'dawn' || night.phase === 'over', reloads: night.reloads > 0 })
    empty.current = night.reloads > 0
  }, [])

  const happens = useCallback((events: readonly NightEvent[]) => {
    const { current: here } = now
    if (!here || events.length === 0) return
    const { playing: { night }, round: { plants, game } } = here
    for (const event of events) {
      stage.current?.tell(event)
      switch (event.kind) {
        case 'comes': case 'king':
          // Whatever somebody meets for the first time comes with its name.
          if (game === 'megaphone') for (const word of event.bug.words) if (plants[word].isNew && !met.current.has(word)) { met.current.add(word); name(word) }
          if (event.kind === 'king') playDry({ kind: 'crack' })
          break
        case 'called':
          if (plants[event.word].isNew && !met.current.has(event.word)) { met.current.add(event.word); here.playing.help(event.word); name(event.word) }
          // Where nobody can be heard it is there to read.
          void latest.current.say(plants[event.word]).then(worked => { if (worked || now.current !== here) return; here.playing.help(event.word); name(event.word); show() })
          break
        case 'hit': playDry({ kind: 'pop', nth: event.chain - 1 }); break
        case 'bounced': playDry({ kind: 'tok' }); break
        case 'off': if (event.bug.words.length > 0) playDry({ kind: 'plop' }); break
        case 'freed': playDry({ kind: 'crack' }); break
        // Nobody knew in time what was on its back.
        case 'bites': for (const word of event.bug.words) here.eaten.add(word); playDry({ kind: 'munch' }); break
        case 'over': here.done(); break
        default: break
      }
    }
    if (night.phase === 'dawn' && events.some(({ kind }) => kind === 'dawn')) playEffect({ kind: 'bloom' })
    show()
  }, [name, show, stage])

  const flow = useFlow({
    onCut: take => { hearing.current += 1; setShouted(all => [...all, { recordingId: take.recordingId, text: '', word: null, over: false }].slice(-KEEPS)) },
    onHeard: take => { void judge(take) },
  })
  const judge = useCallback(async (take: ListeningTake) => {
    const { current: here } = now
    hearing.current = Math.max(0, hearing.current - 1)
    if (!here) return
    const { playing: { night }, round: { id, plants }, signal } = here, over = (text: string, word: number | null) => setShouted(all => all.map(one => one.recordingId === take.recordingId ? { ...one, text, word, over: true } : one))
    if (take.state === 'failed') { over('', null); latest.current.onHurt(take.failure); return }
    // The nearest ones are what somebody means who says something that could be several.
    const there = [...night.bugs].filter(({ state }) => state === 'comes' || state === 'eats').sort((one, other) => other.at - one.at).flatMap(({ words }) => words)
    try {
      const came = await insist(() => hearGardenWord(worldSession(), { roundId: id, recordingId: take.recordingId, there: there.map(word => plants[word].id), helped: there.filter(word => (helped.current.get(word) ?? 0) > performance.now()).map(word => plants[word].id) }), signal)
      const word = came.plant === null ? null : plants.findIndex(plant => plant.id === came.plant)
      over(word === null ? came.transcript : plants[word].text, word)
      stage.current?.says(word === null ? came.transcript : plants[word].text)
      const events = word === null || word < 0 ? [] : here.playing.said(word)
      if (events.length > 0) happens(events); else { stage.current?.falls(); if (came.heard) playDry({ kind: 'tok' }) }
    } catch (error) { over('', null); if (ended(error)) here.done(); else if (!left(error)) latest.current.onHurt(error) }
  }, [happens, insist, stage])

  /** With the megaphone the microphone is on as long as the night goes on, and off as soon as it stands still. */
  const deaf = useCallback(() => { listening.current?.abort(gone()); listening.current = null; heardOf.current = false }, [])
  const listens = useCallback(() => {
    const { current: here } = now, itemId = here?.round.itemId
    if (!here || !itemId || here.round.game !== 'megaphone' || listening.current) return
    const own = under(here.signal)
    listening.current = own; ear.current = createEar(PAUSE_S); hearing.current = 0
    insist(() => flow.start(itemId, Math.max(CONTINUOUS_RECORDING_POLICY.shortestPauseMs, PAUSE_S * 1000), own.signal), own.signal)
      .catch((error: unknown) => { if (!left(error)) latest.current.onHurt(error) })
  }, [flow, insist])

  /** So much time has gone by in the picture. */
  const tick = useCallback((seconds: number) => {
    const { current: here } = now
    if (!here?.on || still.current) return
    // Whoever reads something is not shot at, and nobody listens to them.
    if (!present.here()) { deaf(); return }
    let pace = 1
    if (here.round.game === 'megaphone') {
      const { recording, starting, spectrum } = flow.now.current
      listens()
      if (!recording) {
        // It has gone off by itself, so nobody could do anything any more.
        if (heardOf.current && !starting) { latest.current.pause(true); setWaits(true) }
        return
      }
      heardOf.current = true
      const heard = spectrum.get()
      if (heard) ear.current.hear(heard.data)
      stage.current?.speak(ear.current.speaking)
      if (ear.current.speaking) alone.current = 0
      pace = ear.current.speaking ? SPEAKING : hearing.current > 0 ? HEARING : 1
    }
    alone.current += seconds
    const events = here.playing.step(seconds, pace), { phase, reloads } = here.playing.night
    if (events.length > 0) happens(events); else if (empty.current && reloads === 0) show()
    if (alone.current > ALONE_S && (phase === 'night' || phase === 'king')) { latest.current.pause(true); setWaits(true) }
  }, [deaf, flow, happens, listens, present, show, stage])

  /** The whole night. Done once it is day again. */
  const play = useCallback(async (round: GardenRoundView, game: Game, hard: number, beds: readonly { plant: number; shown: Shown }[], signal: AbortSignal): Promise<Came> => {
    const over = new Promise<void>((done, gone) => {
      const playing = startNight({ game, lanes: beds.length, words: round.plants.length, hard, alike: (one, other) => soundsLike(round.plants[one].text, round.plants[other].text), random: Math.random })
      signal.addEventListener('abort', () => gone(signal.reason), { once: true })
      now.current = { playing, round, signal, done, eaten: new Set(), on: false }
    })
    over.catch(() => {})
    met.current = new Set(); helped.current = new Map(); hearing.current = 0; alone.current = 0; empty.current = false; still.current = false; ear.current = createEar(PAUSE_S)
    setNamed(new Set()); setShouted([]); setPaused(false); setWaits(false)
    const { playing: { night }, eaten } = now.current!
    came.current = () => ({ freed: night.freed, chain: night.longest, eaten: [...eaten].map(word => round.plants[word].id) })
    // It gets dark at once, and they come as soon as somebody can do something about them.
    stage.current?.night(night, beds.map(({ shown }) => shown))
    show()
    try {
      if (game === 'megaphone') {
        if (!round.itemId) throw new Error('There is nothing that a recording could belong to.')
        const { itemId } = round
        await insist(() => enterDrillVisit(round.sessionId, itemId), signal)
        for (; !flow.now.current.recording; await wait(BACK_MS, signal)) if (!still.current && present.here()) listens()
      }
      if (now.current) now.current.on = true
      await over
      return came.current()
    } finally {
      now.current = null
      if (game === 'megaphone') { stage.current?.speak(false); if (signal.aborted) deaf(); else { await flow.stop(signal).catch(() => {}); listening.current = null } }
    }
  }, [deaf, flow, insist, listens, present, show, stage])

  /** Something is shot at one of the words of a beetle. */
  const shoot = useCallback((bug: number, word: number) => {
    const { current: here } = now
    alone.current = 0
    if (!here || here.round.game !== 'slingshot') return
    const { playing, round: { id, plants }, signal } = here, { call } = playing.night
    const events = playing.shoot(bug, word)
    if (call && events.some(({ kind }) => kind === 'hit' || kind === 'bounced')) insist(() => noteGardenCall(worldSession(), { roundId: id, plant: plants[call.word].id, taken: plants[word].id, helped: call.helped, seconds: call.since }), signal).catch((error: unknown) => { if (ended(error)) here.done(); else if (!left(error)) noteFault('Garden', error) })
    if (events.some(({ kind }) => kind === 'bounced')) name(word)
    happens(events)
  }, [happens, insist, name])
  /** Hears the word that is called once more. */
  const again = useCallback(() => { alone.current = 0; const { current: here } = now, call = here?.playing.night.call; if (here && call) void latest.current.say(here.round.plants[call.word]) }, [])
  /** Somebody wants to know the word: the one that is called, or the one on a sign. */
  const help = useCallback((word?: number) => {
    const { current: here } = now, asked = word ?? here?.playing.night.call?.word
    alone.current = 0
    if (!here || asked === undefined) return
    here.playing.help(asked); name(asked); show()
  }, [name, show])
  const pause = useCallback((on: boolean) => {
    const { current: here } = now
    alone.current = 0
    if (!here) return
    setPaused(on); setWaits(false); still.current = on
    if (on) deaf()
  }, [deaf])
  latest.current = { say, onHurt, pause }
  /** Somebody reads the card of a word, and nothing goes by meanwhile. */
  const hold = useCallback((open: boolean) => { present.reads(open); alone.current = 0 }, [present])
  useEffect(() => () => { now.current = null }, [])
  return useMemo(() => ({ view, paused, waits, named, shouted, flow, tick, play, came: () => came.current(), shoot, again, help, hold, pause }), [view, paused, waits, named, shouted, flow, tick, play, shoot, again, help, hold, pause])
}
