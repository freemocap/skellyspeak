import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode, type RefObject } from 'react'
import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { useI18n } from '../../../components/localization/i18n'
import { nextGoal } from '../../../domain/world/economy'
import { nextStep } from '../../../domain/world/next-step'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { Ground } from '../../../domain/world/town'
import { overhead, type TalkMoment } from '../../../domain/world/talk'
import type { Difficulty, VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound, unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { lastEntry, useWorldStore } from '../../../state/world/world'
import { NOTHING_COVERED, type Covered } from '../covered'
import { muddle } from '../art/thorns'
import { Patches } from '../Counters'
import { Glyph, PixelArt } from '../PixelArt'
import { Dialogue } from './Dialogue'
import { createTownEngine, type Target, type TownEngine, type TownEvents } from './engine'
import { GoalChip } from './GoalChip'
import { DIRECTIONS } from './keys'
import { PlacePanel } from './PlacePanel'
import { PursePanel } from './PursePanel'
import { archetypeOf, calledIn, keeperOf, placeOf, regionOf, stuckIn, tierOf } from '../residents'
import { murmur, pitchOf } from '../sound/voices'
import { drawVillage, planKey, sceneryPlan } from './studio'
import { TownHud } from './TownHud'
import { usePurse } from './usePurse'
import { WelcomePanel } from './WelcomePanel'

/** How long work on a building is worth watching. */
const HAMMERING_MS = 1500
const ADMIRING_MS = 1700
/** How long thorns that let go out of sight are looked at once the talk is over. */
const GLANCE_MS = 2600
const NOTICE_MS = 4200
const FAREWELL_MS = 3600
const WALKED = 'skellyspeak:town:walked'
/** Villages where the learner has been received. */
const RECEIVED = 'skellyspeak:town:received'

/** What the ground sounds like underfoot. */
const FOOTING: Partial<Record<Ground, 'stone' | 'sand' | 'wood'>> = { path: 'stone', plaza: 'stone', stairs: 'stone', cliff: 'stone', sand: 'sand', soil: 'sand', lot: 'sand', dock: 'wood' }
const HAMMER_MS = 290

/** Who shows what was decided, by the wish. */
const WISHES_AT: Record<string, string> = { square: 'greeter-neighbor', awning: 'shopkeeper', cat: 'home-neighbor', sign: 'barista', vane: 'artisan', bed: 'gardener' }

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
/** What can change about a village while it is looked at. */
interface Standing { village: string; places: ReadonlyMap<string, { tier: number; cleared: number }>; free: ReadonlySet<string>; wishes: string }
const standingOf = (village: VillageView): Standing => ({
  village: village.id, places: new Map(village.buildings.map(({ slotId, tier, cleared }) => [slotId, { tier, cleared }])),
  free: new Set(village.npcs.filter(npc => npc.free).map(npc => npc.id)), wishes: JSON.stringify(village.wishes),
})
const sameTarget = (a: Target | null, b: Target | null) => a?.kind === b?.kind && a?.id === b?.id

/** A conversation as the village shows it: with whom, what was just said, and how much of
 * the view its window hides. */
export interface HeldTalk { npcId: string; moment: TalkMoment; covered: Covered }

/** One village on screen. The engine moves it; this names what is there, opens what
 * the learner walks up to, and turns changes in the village into something to see. */
export function TownScene({ catalog, snapshot, village, active, now, talk: held, onReady, onFailed, onLeave, onRules, onTalk, onWater }: {
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  village: VillageView
  active: boolean
  now: Date
  /** The conversation being held here, in a window that covers part of the view. */
  talk: HeldTalk | null
  /** The village is drawn and moving. */
  onReady: () => void
  /** It could not be drawn at all. */
  onFailed: (error: unknown) => void
  onLeave: () => void
  onRules: () => void
  /** Goes into conversation; false when it could not be opened. */
  onTalk: (npcId: string, errand: string | null, difficulty: Difficulty | null) => Promise<boolean>
  /** How near the learner is to running water, from 0 to 1. */
  onWater: (near: number) => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const { busy, buyItem, giveItem, upgradeBuilding, parting, parted } = useWorldStore()
  const talking = held?.npcId ?? null
  const scene = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const counter = useRef<HTMLButtonElement>(null)
  const payer = useRef<Target | null>(null)
  const works = useRef<Promise<void> | null>(null)
  const shown = useRef<Standing | null>(null)
  /** Thorns that let go during a talk, somewhere else than where it was held. */
  const elsewhere = useRef<string | null>(null)
  const [engine, setEngine] = useState<TownEngine | null>(null)
  const [drawn, setDrawn] = useState(false)
  const [near, setNear] = useState<Target | null>(null)
  const [open, setOpen] = useState<Target | 'purse' | null>(null)
  const [greeting, setGreeting] = useState<string | null>(null)
  const [farewell, setFarewell] = useState<string | null>(null)
  const [walked, setWalked] = useState(() => localStorage.getItem(WALKED) !== null)
  const [notices, setNotices] = useState<{ id: number; text: string }[]>([])
  const [calling, setCalling] = useState(false)
  const [building, setBuilding] = useState<string | null>(null)
  const told = useRef(0)
  /** Says something over the village: at once, or once whatever is being said has been read. */
  const tell = useCallback((text: string, after = false) => {
    const notice = { id: ++told.current, text }
    setNotices(waiting => after ? [...waiting, notice] : [notice])
  }, [])
  const notice = notices.at(0) ?? null
  const more = notices.length > 1
  const coins = usePurse({ balance: snapshot.coinBalance, engine, active: active && drawn, payer, counter })

  const language = languageFor(village.languageId, village.varietyId)
  const phrases = useMemo(() => phrasesFor(catalog.phrasebook, village.languageId, village.varietyId), [catalog, village.languageId, village.varietyId])
  const plan = sceneryPlan(village, catalog, now)
  const key = planKey(plan)
  const sun = sunHeight(village.globeLat, village.globeLon, now)
  const { onboardingStep } = snapshot.behavioralState
  const goal = useMemo(() => nextGoal(village, catalog, coins), [village, catalog, coins])
  const next = useMemo(() => nextStep(village, catalog, onboardingStep, goal), [village, catalog, goal, onboardingStep])

  const [away, setAway] = useState(false)
  const events = useRef<TownEvents>({ near() {}, reached() {}, greeting() {}, walking() {}, step() {}, water() {}, away() {} })
  events.current = {
    near: setNear,
    reached: target => { if (talking === null) setOpen(target) },
    greeting: id => {
      setGreeting(id)
      const greeter = village.npcs.find(npc => npc.id === id)
      if (greeter && language) murmur(pitchOf(catalog, village, greeter), language.greeting.text)
    },
    step: on => playEffect({ kind: 'step', on: FOOTING[on] ?? 'grass' }),
    water: onWater,
    away: setAway,
    walking: () => { if (!walked) { localStorage.setItem(WALKED, ''); setWalked(true) } },
  }

  useLayoutEffect(() => {
    if (!canvas.current || !layer.current) return
    const made = createTownEngine({ canvas: canvas.current, layer: layer.current, events: {
      near: target => events.current.near(target), reached: target => events.current.reached(target),
      greeting: id => events.current.greeting(id), walking: () => events.current.walking(),
      step: on => events.current.step(on), water: near => events.current.water(near), away: gone => events.current.away(gone),
    } })
    const watch = new ResizeObserver(() => made.resize())
    watch.observe(canvas.current)
    setEngine(made)
    return () => { watch.disconnect(); made.dispose(); shown.current = null }
  }, [])
  useEffect(() => engine?.setSun(sun), [engine, sun])
  useEffect(() => engine?.setStill(still), [engine, still])
  // Behind a window that hides all of it, nothing has to be drawn.
  const unseen = held?.covered.whole === true
  useEffect(() => engine?.setActive(active && !unseen), [engine, active, unseen])

  // Draw the village whenever something in it changed, and show what did.
  const stuck = useMemo(() => stuckIn(village), [village])
  const latest = useRef({ village, plan, talking, onReady, onFailed })
  latest.current = { village, plan, talking, onReady, onFailed }
  useEffect(() => {
    if (!engine) return
    let gone = false
    const { village: current, plan: wanted, talking: host } = latest.current
    const before = shown.current
    shown.current = standingOf(current)
    const cast = current.npcs.filter(npc => npc.free).map(npc => ({ id: npc.id, slotId: npc.slotId, look: npc.look }))
    const captives = stuckIn(current).map(npc => ({ id: npc.id, slotId: npc.slotId, look: npc.look, near: npc.withinReach }))
    if (before?.village !== current.id) {
      drawVillage(wanted).then(scenery => {
        if (gone) return
        engine.enter(scenery, cast, 'road')
        engine.setStuck(captives)
        setDrawn(true)
        // Somebody who has only just arrived is received: they walk straight up to the guide.
        const guide = current.npcs.find(npc => npc.role === 'guide' && npc.visits === 0 && npc.contactId === null)
        const received = localStorage.getItem(RECEIVED)?.split(' ') ?? []
        if (guide && !received.includes(current.id)) {
          localStorage.setItem(RECEIVED, [...received, current.id].join(' '))
          engine.approach({ kind: 'villager', id: guide.id }, true)
        }
        latest.current.onReady()
      }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
      return () => { gone = true }
    }
    const was = (slotId: string) => before.places.get(slotId) ?? { tier: 0, cleared: 0 }
    const opened = current.buildings.filter(({ slotId, tier }) => tier > 0 && was(slotId).tier === 0)
    // The last drop at one place and the first at the next can come together; the eye goes to the first.
    const letGo = opened[0] ?? current.buildings.find(({ slotId, tier, cleared }) => tier === 0 && cleared > was(slotId).cleared)
    const built = current.buildings.find(({ slotId, tier }) => tier > was(slotId).tier)
    const decided = before.wishes !== JSON.stringify(current.wishes) ? current.wishes.find(({ id }) => !before.wishes.includes(`"${id}"`)) : undefined
    const freed = current.npcs.filter(npc => npc.free && !before.free.has(npc.id))
    const giver: Target | 'hero' = host === null ? payer.current ?? 'hero' : { kind: 'villager', id: host }
    // What was understood flies over as a drop, and only then does anything let go.
    const landed = letGo && works.current === null ? new Promise<void>(done => engine.pour(letGo.slotId, giver, () => { playEffect({ kind: 'drip' }); done() })) : works.current
    void Promise.all([drawVillage(wanted), landed]).then(([scenery]) => {
      if (gone) return
      if (letGo) { engine.open(scenery, letGo.slotId); playEffect({ kind: 'bloom' }) }
      else engine.finish(scenery, built?.slotId ?? (decided && current.npcs.find(npc => npc.templateNpcId === WISHES_AT[decided.id])?.slotId) ?? current.buildings[0].slotId)
      if (decided && !letGo) playEffect({ kind: 'bloom' })
      engine.setStuck(captives)
      engine.setCast(cast, freed.map(npc => npc.id))
      const own = host !== null && current.npcs.find(npc => npc.id === host)?.slotId
      if (letGo && host !== null && letGo.slotId !== own) elsewhere.current = letGo.slotId
      if (!before.places.size || freed.length === 0) return
      for (const { id } of freed) engine.hearts(id)
      if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
      if (opened.some(({ archetypeId }) => archetypeOf(catalog, archetypeId).role === 'plaza')) tell(tr('{village} is awake.', { village: current.name }))
      for (const npc of freed) tell(tr('The thorns let go of {name}.', { name: calledIn(current.languageId, npc, tr.locale) }), true)
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true }
  }, [engine, village.id, key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Once a talk is over, thorns that let go behind the learner's back are looked at.
  useEffect(() => {
    if (!engine || talking !== null || elsewhere.current === null) return
    const place = village.buildings.find(({ slotId }) => slotId === elsewhere.current)
    elsewhere.current = null
    const person = place && village.npcs.find(npc => npc.slotId === place.slotId)
    if (!place || !person) return
    engine.point({ kind: 'villager', id: person.id }, true)
    const name = tr(tierOf(archetypeOf(catalog, place.archetypeId), 1).name)
    if (place.tier === 0) tell(tr('{place}: {count} patches of thorns left', { place: name, count: place.thorns - place.cleared }), true)
    const timer = setTimeout(() => engine.point(null), GLANCE_MS)
    return () => clearTimeout(timer)
  }, [engine, talking]) // eslint-disable-line react-hooks/exhaustive-deps

  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  const subject = open === 'purse' ? null : open
  // Going into a conversation, the learner joins whoever it is with and the camera keeps
  // the two of them clear of its window.
  useEffect(() => { if (talking !== null) { setOpen(null); engine?.join({ kind: 'villager', id: talking }) } }, [engine, talking])
  const hidden = held?.covered ?? (subject ? covered : NOTHING_COVERED)
  useEffect(() => { engine?.attend(talking !== null ? { kind: 'villager', id: talking } : subject, hidden) }, [engine, talking, subject, hidden])
  const doing = held?.moment.doing ?? null
  useEffect(() => { engine?.speak(doing === 'speaking' ? talking : doing === 'recording' ? 'hero' : null) }, [engine, talking, doing])
  const close = useCallback(() => setOpen(null), [])
  const facing = useRef(false)
  useEffect(() => {
    const now = open !== null || talking !== null
    if (now !== facing.current && drawn) playEffect({ kind: now ? 'open' : 'close' })
    facing.current = now
  }, [open, talking, drawn])
  const visit = useCallback((target: Target) => { setOpen(null); engine?.approach(target) }, [engine])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotices(waiting => waiting.slice(1)), more ? NOTICE_MS / 2 : NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, more])

  // Whoever the learner has just walked away from says goodbye, in their own words.
  useEffect(() => {
    if (!active || !drawn || parting?.villageId !== village.id) return
    parted()
    engine?.hearts(parting.npcId)
    setFarewell(parting.npcId)
    const host = village.npcs.find(npc => npc.id === parting.npcId)
    if (host && phrases) murmur(pitchOf(catalog, village, host), phrases.farewell.text)
  }, [active, drawn, engine, parting, parted, village, catalog, phrases])
  useEffect(() => {
    if (farewell === null) return
    const timer = setTimeout(() => setFarewell(null), FAREWELL_MS)
    return () => clearTimeout(timer)
  }, [farewell])

  // A visit that got as far as its goodbye is news once the learner is back.
  const known = useRef(lastEntry(snapshot))
  useEffect(() => {
    if (!active || !drawn) return
    const since = known.current
    known.current = lastEntry(snapshot)
    for (const { sequence, villageId, metadata } of snapshot.recentLedger) {
      const host = sequence > since && villageId === village.id && metadata.kind === 'visitFinished' ? village.npcs.find(npc => npc.id === metadata.npcId) : undefined
      if (host) tell(tr('You finished a visit with {name}.', { name: calledIn(village.languageId, host, tr.locale) }), true)
    }
  }, [active, drawn, snapshot, village, tell, tr])

  // Being offered the next level of the language is news as well.
  const offered = useRef(village.nextDifficulty)
  useEffect(() => {
    const { nextDifficulty } = village
    if (!active || !drawn || nextDifficulty === offered.current) return
    offered.current = nextDifficulty
    if (!nextDifficulty) return
    tell(tr('You can now talk at the next level: {level}', { level: tr(difficultyLabel(nextDifficulty)) }), true)
    if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
  }, [active, drawn, village, tell, tr])

  useEffect(() => {
    if (!active || !engine || talking !== null) return
    const press = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || at.closest('input, textarea, select, dialog, [role="dialog"]')) return
      if (at !== document.body && !scene.current?.contains(at)) return
      const direction = DIRECTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
      if (direction) { event.preventDefault(); if (event.type === 'keydown') unlockRewardAudio(); engine.press(direction, event.type === 'keydown') }
      else if (event.type === 'keydown' && !event.repeat && (event.key.toLowerCase() === 'e' || (event.key === 'Enter' && at === document.body))) engine.interact()
    }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', press)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('keyup', press) }
  }, [active, engine, talking])

  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)
  const speech = { lang: language.languageTag, dir: language.direction }

  async function build(slotId: string) {
    if (!engine) return
    // Close the plan and watch: the drawing is ready, so only what the learner does takes time.
    setOpen(null)
    setBuilding(slotId)
    engine.point({ kind: 'building', id: slotId }, true)
    engine.work(slotId)
    works.current = pause(still ? 0 : HAMMERING_MS)
    const hammering = setInterval(() => playEffect({ kind: 'hammer' }), HAMMER_MS)
    void works.current.then(() => clearInterval(hammering))
    const result = await upgradeBuilding(village.id, slotId)
    if (!result) { engine.work(null); engine.point(null); setBuilding(null); works.current = null; return }
    await works.current
    works.current = null
    if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
    await pause(still ? 0 : ADMIRING_MS)
    setBuilding(null)
    engine.point(null, true)
  }

  async function buy(itemId: string, mode: 'target_language' | 'gesture_assisted') {
    const keeper = keeperOf(village)
    const result = await buyItem(village.id, itemId, mode)
    if (!result || !keeper) return
    engine?.hearts(keeper.id)
    playEffect({ kind: 'bought' })
    const item = catalog.templates.shop_items.find(entry => entry.id === itemId)
    if (item) tell(tr('In your bag: {item}', { item: tr(item.label) }))
  }

  async function give(npcId: string, inventoryId: string) {
    const result = await giveItem(village.id, npcId, inventoryId)
    if (!result) return false
    engine?.hearts(npcId)
    const friend = result.snapshot.villages.find(entry => entry.id === village.id)?.npcs.find(npc => npc.id === npcId)
    if (friend && result.newHeart) tell(tr('{name}: {count} hearts', { name: calledIn(village.languageId, friend, tr.locale), count: friend.hearts }))
    return true
  }

  const talk = async (npcId: string, errand: string | null = null, difficulty: Difficulty | null = null) => {
    payer.current = { kind: 'villager', id: npcId }
    setCalling(true)
    // Coming back then shows the village, with the coins flying in from whoever paid them.
    if (await onTalk(npcId, errand, difficulty)) setOpen(null)
    setCalling(false)
  }
  const ask = (itemId: string) => {
    const keeper = keeperOf(village)
    if (!keeper) return
    if (keeper.languageCredits > 0) void buy(itemId, 'target_language')
    else void talk(keeper.id, itemId)
  }

  const nameOf = (target: Target): string => {
    if (target.kind === 'villager') { const npc = village.npcs.find(entry => entry.id === target.id); return npc ? calledIn(village.languageId, npc, tr.locale) : '' }
    const building = village.buildings.find(entry => entry.slotId === target.id)
    return building ? tr(tierOf(archetypeOf(catalog, building.archetypeId), building.tier).name) : ''
  }
  const labelOf = (target: Target) => target.kind === 'villager' ? tr('Talk to {name}', { name: nameOf(target) }) : tr('Look at: {place}', { place: nameOf(target) })
  const pinned = (target: Target) => ({
    ref: (element: HTMLElement | null) => { engine?.pin(target, element) },
    // An open card names its own subject, and what is being built has no name until it stands there.
    'data-near': sameTarget(target, near) && !sameTarget(target, subject) && building !== target.id ? '' : undefined,
  })
  const pressed = (target: Target, label = labelOf(target), goal = target) => ({
    'aria-label': label,
    onClick: () => { unlockRewardAudio(); visit(goal) },
    onPointerEnter: () => engine?.point(target),
    onPointerLeave: () => engine?.point(null),
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.currentTarget.matches(':focus-visible')) engine?.point(target, true) },
    onBlur: () => engine?.point(null),
  })
  const host = subject?.kind === 'villager' ? village.npcs.find(npc => npc.id === subject.id) : undefined
  const place = subject?.kind === 'building' ? village.buildings.find(entry => entry.slotId === subject.id) : undefined

  const said = held && overhead(held.moment)
  /** Something is being opened or built. Nothing else asks for attention meanwhile. */
  const busyHere = building !== null

  return <section ref={scene} className="world-scene town" aria-label={village.name} data-talking={talking === null ? undefined : ''}>
    <Grounds canvas={canvas} engine={engine} onPress={(x, y) => {
      if (talking !== null) return
      if (open) { setOpen(null); engine?.attend(null) }
      engine?.walkTo(x, y)
    }}><div className="town-labels" inert={talking !== null}><div ref={layer} className="town-layer">
      {engine && drawn && village.buildings.filter(({ tier }) => tier > 0).map(building => {
        const target: Target = { kind: 'building', id: building.slotId }
        const ready = goal?.slotId === building.slotId && goal.short === 0
        return <div key={building.slotId} className="town-pin place" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag">{nameOf(target)}</span></button>
          {ready && !open && !busyHere && <span className="town-cue" aria-hidden="true"><Glyph name="hammer" scale={3} /></span>}
        </div>
      })}
      {engine && drawn && village.npcs.filter(npc => npc.withinReach).map(npc => {
        const target: Target = { kind: 'villager', id: npc.id }
        return <div key={npc.id} className="town-pin person" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag"><span {...speech}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}{!npc.free && <Patches gone={placeOf(village, npc)?.cleared ?? 0} all={placeOf(village, npc)?.thorns ?? 0} />}</span></button>
          {(npc.visits === 0 || npc.asks) && greeting === null && !open && !busyHere && talking === null && <span className="town-cue" aria-hidden="true"><Glyph name="call" scale={3} /></span>}
          {talking !== null ? talking === npc.id && (said?.theirs ? <span key={held!.moment.theirs!.turn} className="speech long"><span dir="auto" lang={speech.lang}>{said.theirs}</span></span> : doing === 'thinking' && <span className="speech"><Pondering /></span>)
            : farewell === npc.id && phrases ? !open && <Said {...phrases.farewell} speech={speech} />
            : greeting === npc.id && !open && <Said {...language.greeting} speech={speech} />}
        </div>
      })}
      {/* From behind the thorns of more than one place only a jumble comes through. */}
      {engine && drawn && talking === null && !open && stuck.filter(npc => !npc.withinReach).map((npc, index) => <div key={npc.id} className="town-pin person stuck" style={{ '--label-turn': index } as CSSProperties} ref={element => { engine.pin({ kind: 'villager', id: npc.id }, element) }}>
        <span className="speech" aria-hidden="true"><PixelArt art={muddle(index * 7 + 3)} /></span>
      </div>)}
      {engine && held && <div className="town-pin person hero" ref={engine.pinHero}>
        {doing === 'recording' ? <span className="speech"><Glyph name="voice" /></span> : said?.mine && <span key={held.moment.mine!.turn} className="speech long"><span dir="auto" lang={speech.lang}>{said.mine}</span></span>}
      </div>}
    </div></div></Grounds>
    <TownHud village={village} catalog={catalog} now={now} timeZone={regionOf(catalog, village).time_zone} night={darkness(sun) > 0.6} coins={coins} counterRef={counter}
      bagCount={snapshot.inventory.reduce((sum, item) => sum + item.quantity, 0)} purseOpen={open === 'purse'} busy={talking !== null} onMap={onLeave} onPurse={() => setOpen(open === 'purse' ? null : 'purse')} />
    {next && !open && !building && !notice && talking === null && <GoalChip step={next} village={village} onGo={visit} />}
    <p className="town-notice" role="status">{notice && <span key={notice.id} className="world-chip">{notice.text}</span>}</p>
    {away && !open && talking === null && <button type="button" className="world-button town-back" onClick={() => engine?.lookBack()}><Glyph name="home" />{tr('Back to where you are')}</button>}
    {!open && !building && drawn && talking === null && !away && <div className="town-prompt">
      {near ? <button type="button" className="world-button primary" onClick={() => { unlockRewardAudio(); engine?.interact() }}><span className="world-key" aria-hidden="true">E</span>{labelOf(near)}</button>
        : !walked && <p className="scene-caption"><span className="by-pointer">{tr('Press where you want to walk, or use the arrow keys.')}</span><span className="by-touch">{tr('Tap where you want to walk.')}</span></p>}
    </div>}
    {host && <Dialogue key={host.id} npc={host} village={village} now={now} language={language} welcome={host.role === 'guide' && host.visits === 0 && !host.visitOpen ? phrases?.welcome : undefined} thanks={phrases?.thanks} harder={village.nextDifficulty} catalog={catalog} bag={snapshot.inventory} busy={busy || calling}
      onTalk={difficulty => void talk(host.id, null, difficulty)} onShelves={host.role === 'shopkeeper' ? () => setOpen({ kind: 'building', id: host.slotId }) : undefined}
      onWords={host.role === 'guide' ? () => setOpen({ kind: 'building', id: host.slotId }) : undefined}
      onGive={inventoryId => give(host.id, inventoryId)} onClose={close} onCover={setCovered} />}
    {place && (archetypeOf(catalog, place.archetypeId).role === 'welcome' && place.tier > 0
      ? <WelcomePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} busy={busy || calling}
          onTalk={npcId => void talk(npcId)} onBuild={() => void build(place.slotId)} onVisit={visit} onClose={close} onCover={setCovered} />
      : <PlacePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} busy={busy || calling}
          onTalk={npcId => void talk(npcId)} onAsk={ask} onPoint={itemId => void buy(itemId, 'gesture_assisted')} onBuild={() => void build(place.slotId)}
          onVisit={visit} onRules={onRules} onClose={close} onCover={setCovered} />)}
    {open === 'purse' && <PursePanel snapshot={snapshot} catalog={catalog} onRules={onRules} onClose={close} />}
  </section>
}

/** How far a press may slip before it is a drag. */
const SLIP = 6

/** The ground of the village and whatever stands on it. A press on open ground is somewhere to
 * walk to; a drag, wherever it begins, moves the view, and the wheel brings it closer. */
function Grounds({ canvas, engine, onPress, children }: { canvas: RefObject<HTMLCanvasElement | null>; engine: TownEngine | null; onPress: (clientX: number, clientY: number) => void; children: ReactNode }) {
  const ground = useRef<HTMLDivElement>(null)
  const hand = useRef<{ x: number; y: number } | null>(null)
  /** A drag that began on a house must not also be a press on its door. */
  const dragged = useRef(false)
  const [dragging, setDragging] = useState(false)
  // React listens to the wheel without being able to keep the page from scrolling.
  useEffect(() => {
    const element = ground.current
    if (!element || !engine) return
    let last = 0
    const turn = (event: WheelEvent) => {
      event.preventDefault()
      // A touchpad sends dozens of these for one stroke.
      if (Math.abs(event.deltaY) < 3 || event.timeStamp - last < 180) return
      last = event.timeStamp
      engine.zoom(event.deltaY < 0, event.clientX, event.clientY)
    }
    element.addEventListener('wheel', turn, { passive: false })
    return () => element.removeEventListener('wheel', turn)
  }, [engine])
  const release = () => { hand.current = null; setDragging(false) }
  return <div ref={ground} className="town-ground" data-dragging={dragging ? '' : undefined}
    onPointerDown={event => { if (event.button !== 0) return; unlockRewardAudio(); dragged.current = false; hand.current = { x: event.clientX, y: event.clientY } }}
    onPointerMove={event => {
      const held = hand.current
      if (!held) return
      const [across, down] = [event.clientX - held.x, event.clientY - held.y]
      if (!dragged.current) {
        if (Math.hypot(across, down) < SLIP) return
        dragged.current = true
        setDragging(true)
        // From here on it goes on outside the village as well.
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }
      engine?.drag(across, down)
      hand.current = { x: event.clientX, y: event.clientY }
    }}
    onPointerUp={event => { const pressed = hand.current !== null && !dragged.current && event.target === canvas.current; release(); if (pressed) onPress(event.clientX, event.clientY) }}
    onPointerCancel={release}
    onClickCapture={event => { if (!dragged.current) return; dragged.current = false; event.preventDefault(); event.stopPropagation() }}>
    <canvas ref={canvas} className="town-canvas" aria-hidden="true" />
    {children}
  </div>
}

/** Three dots that take turns, while somebody works out what to say. */
const Pondering = () => <span className="pondering" aria-hidden="true"><i /><i /><i /></span>

/** Words over somebody's head, with how they sound where the script does not tell. */
function Said({ text, romanized, speech }: { text: string; romanized?: string | null; speech: { lang: string | undefined; dir: 'ltr' | 'rtl' } }) {
  return <span className="speech"><span {...speech}>{text}</span>{romanized && <small>{romanized}</small>}</span>
}
