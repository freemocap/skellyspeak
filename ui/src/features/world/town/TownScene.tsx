import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode, type RefObject } from 'react'
import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { useI18n } from '../../../components/localization/i18n'
import { nextGoal } from '../../../domain/world/economy'
import { nextStep } from '../../../domain/world/next-step'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { Ground } from '../../../domain/world/town'
import { overhead, type TalkMoment } from '../../../domain/world/talk'
import type { Difficulty, VillageBuildingView, VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound, unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { lastEntry, useWorldStore } from '../../../state/world/world'
import { NOTHING_COVERED, type Covered } from '../covered'
import { Glyph } from '../PixelArt'
import { Dialogue } from './Dialogue'
import { createTownEngine, type Direction, type Target, type TownEngine, type TownEvents } from './engine'
import { GoalChip } from './GoalChip'
import { PlacePanel } from './PlacePanel'
import { PursePanel } from './PursePanel'
import { archetypeOf, calledIn, keeperOf, regionOf, tierOf } from '../residents'
import { murmur, pitchOf } from '../sound/voices'
import { drawVillage, planKey, sceneryPlan } from './studio'
import { TownHud } from './TownHud'
import { usePurse } from './usePurse'
import { WelcomePanel } from './WelcomePanel'

const KEYS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }
/** How long work on a building is worth watching. */
const HAMMERING_MS = 1500
const ADMIRING_MS = 1700
const NOTICE_MS = 4200
const FAREWELL_MS = 3600
const WALKED = 'skellyspeak:town:walked'
/** Villages where the learner has been received. */
const RECEIVED = 'skellyspeak:town:received'

/** What the ground sounds like underfoot. */
const FOOTING: Partial<Record<Ground, 'stone' | 'sand' | 'wood'>> = { path: 'stone', plaza: 'stone', stairs: 'stone', cliff: 'stone', sand: 'sand', soil: 'sand', lot: 'sand', dock: 'wood' }
const HAMMER_MS = 290

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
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
  const shown = useRef<{ village: string; tiers: Map<string, number>; people: Set<string> } | null>(null)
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
  const month = now.getMonth()
  // Only the season changes the scenery; the minute hand does not.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => sceneryPlan(village, catalog, now), [village, catalog, month])
  const key = useMemo(() => planKey(plan), [plan])
  const sun = sunHeight(village.globeLat, village.globeLon, now)
  const discount = snapshot.upgradeDiscount
  const { onboardingStep } = snapshot.behavioralState
  const goal = useMemo(() => nextGoal(village, catalog, coins, discount), [village, catalog, coins, discount])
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

  // Draw the village whenever something in it was built, and show what changed.
  const latest = useRef({ village, plan, onReady, onFailed })
  latest.current = { village, plan, onReady, onFailed }
  useEffect(() => {
    if (!engine) return
    let gone = false
    void Promise.all([drawVillage(latest.current.plan), works.current]).then(([scenery]) => {
      if (gone) return
      const { village: current } = latest.current
      const cast = current.npcs.map(npc => ({ id: npc.id, slotId: npc.slotId, look: npc.look }))
      const before = shown.current
      const tiers = new Map(current.buildings.map(building => [building.slotId, building.tier]))
      shown.current = { village: current.id, tiers, people: new Set(cast.map(person => person.id)) }
      if (before?.village !== current.id) {
        engine.enter(scenery, cast, 'road')
        setDrawn(true)
        // Somebody who has only just arrived is received: they walk straight up to the guide.
        const guide = current.npcs.find(npc => npc.role === 'guide' && npc.visits === 0 && npc.contactId === null)
        const received = localStorage.getItem(RECEIVED)?.split(' ') ?? []
        if (guide && !received.includes(current.id)) {
          localStorage.setItem(RECEIVED, [...received, current.id].join(' '))
          engine.approach({ kind: 'villager', id: guide.id }, true)
        }
        latest.current.onReady()
        return
      }
      const changed = current.buildings.find(building => building.tier !== before.tiers.get(building.slotId))
      const arrived = cast.filter(person => !before.people.has(person.id)).map(person => person.id)
      if (changed) engine.finish(scenery, changed.slotId)
      engine.setCast(cast, arrived)
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true }
  }, [engine, village.id, key])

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

  // A level is reached by talking as well as by building. Either way it is news, and
  // so is whatever it opened, but only once the learner is here and the dust has settled.
  const level = useRef(village.townLevel)
  useEffect(() => {
    const { townLevel: reached, name, buildings } = village
    const before = level.current
    if (!active || !drawn || building || reached <= before) return
    level.current = reached
    const opened = buildings.map(entry => archetypeOf(catalog, entry.archetypeId)).filter(({ unlock_town_level: opens }) => opens > before && opens <= reached)
    tell(opened.length > 0
      ? tr('{village} is now level {level}. New in the plans: {places}', { village: name, level: reached, places: new Intl.ListFormat(tr.browserLocale, { type: 'conjunction' }).format(opened.map(({ tiers }) => tr(tiers[0].name))) })
      : tr('{village} is now level {level}.', { village: name, level: reached }), true)
    if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
  }, [active, drawn, building, village, catalog, tell, tr])

  // So is being offered the next level of the language.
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
      const direction = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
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
    // Close the plan and watch: the drawing is ready, so only the hammering takes time.
    setOpen(null)
    setBuilding(slotId)
    engine.work(slotId)
    engine.point({ kind: 'building', id: slotId }, true)
    works.current = pause(still ? 0 : HAMMERING_MS)
    const hammering = setInterval(() => playEffect({ kind: 'hammer' }), HAMMER_MS)
    void works.current.then(() => clearInterval(hammering))
    const result = await upgradeBuilding(village.id, slotId)
    if (!result) { engine.work(null); engine.point(null); setBuilding(null); works.current = null; return }
    await works.current
    works.current = null
    setBuilding(null)
    const grown = result.snapshot.villages.find(entry => entry.id === village.id)
    // Growing a level by it has a fanfare of its own.
    if (scene.current && grown?.townLevel === level.current) playRewardSound({ kind: 'milestone' }, scene.current)
    const [arrival] = result.arrived
    const newcomer = grown?.npcs.find(npc => npc.id === arrival)
    if (newcomer) tell(tr('{name} has moved in.', { name: calledIn(village.languageId, newcomer, tr.locale) }))
    await pause(still ? 0 : ADMIRING_MS)
    engine.point(newcomer ? { kind: 'villager', id: newcomer.id } : null, true)
    if (newcomer) { await pause(still ? 0 : ADMIRING_MS * 1.5); engine.point(null) }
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
    if (!building) return ''
    return building.tier > 0 ? tr(tierOf(archetypeOf(catalog, building.archetypeId), building.tier).name) : tr('Empty plot')
  }
  /** What an empty plot is waiting for. */
  const planFor = (building: VillageBuildingView): string => {
    const archetype = archetypeOf(catalog, building.archetypeId)
    const plan = tr(tierOf(archetype, 1).name)
    return village.townLevel < archetype.unlock_town_level ? tr('{place}, from village level {level}', { place: plan, level: archetype.unlock_town_level }) : plan
  }
  const labelOf = (target: Target) => target.kind === 'villager' ? tr('Talk to {name}', { name: nameOf(target) }) : tr('Look at: {place}', { place: nameOf(target) })
  const pinned = (target: Target) => ({
    ref: (element: HTMLElement | null) => { engine?.pin(target, element) },
    // An open card names its own subject, and what is being built has no name until it stands there.
    'data-near': sameTarget(target, near) && !sameTarget(target, subject) && building !== target.id ? '' : undefined,
  })
  const pressed = (target: Target) => ({
    'aria-label': labelOf(target),
    onClick: () => { unlockRewardAudio(); visit(target) },
    onPointerEnter: () => engine?.point(target),
    onPointerLeave: () => engine?.point(null),
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.currentTarget.matches(':focus-visible')) engine?.point(target, true) },
    onBlur: () => engine?.point(null),
  })
  const host = subject?.kind === 'villager' ? village.npcs.find(npc => npc.id === subject.id) : undefined
  const place = subject?.kind === 'building' ? village.buildings.find(entry => entry.slotId === subject.id) : undefined

  const said = held && overhead(held.moment)

  return <section ref={scene} className="world-scene town" aria-label={village.name} data-talking={talking === null ? undefined : ''}>
    <Grounds canvas={canvas} engine={engine} onPress={(x, y) => {
      if (talking !== null) return
      if (open) { setOpen(null); engine?.attend(null) }
      engine?.walkTo(x, y)
    }}><div className="town-labels" inert={talking !== null}><div ref={layer} className="town-layer">
      {engine && drawn && village.buildings.map(building => {
        const target: Target = { kind: 'building', id: building.slotId }
        const ready = goal?.slotId === building.slotId && goal.short === 0
        return <div key={building.slotId} className="town-pin place" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag">{nameOf(target)}{building.tier === 0 && <small>{planFor(building)}</small>}</span></button>
          {ready && !open && <span className="town-cue" aria-hidden="true"><Glyph name="hammer" scale={3} /></span>}
        </div>
      })}
      {engine && drawn && village.npcs.map(npc => {
        const target: Target = { kind: 'villager', id: npc.id }
        return <div key={npc.id} className="town-pin person" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag"><span {...speech}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</span></button>
          {npc.contactId === null && greeting !== npc.id && !open && talking === null && <span className="town-cue" aria-hidden="true"><Glyph name="call" scale={3} /></span>}
          {talking !== null ? talking === npc.id && (said?.theirs ? <span key={held!.moment.theirs!.turn} className="speech long"><span dir="auto" lang={speech.lang}>{said.theirs}</span></span> : doing === 'thinking' && <span className="speech"><Pondering /></span>)
            : farewell === npc.id && phrases ? !open && <Said {...phrases.farewell} speech={speech} />
            : greeting === npc.id && !open && <Said {...language.greeting} speech={speech} />}
        </div>
      })}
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
      ? <WelcomePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} discount={discount} busy={busy || calling}
          onTalk={npcId => void talk(npcId)} onBuild={() => void build(place.slotId)} onVisit={visit} onClose={close} onCover={setCovered} />
      : <PlacePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} discount={discount} busy={busy || calling}
          onTalk={npcId => void talk(npcId)} onAsk={ask} onPoint={itemId => void buy(itemId, 'gesture_assisted')} onBuild={() => void build(place.slotId)}
          onVisit={slotId => visit({ kind: 'building', id: slotId })} onRules={onRules} onClose={close} onCover={setCovered} />)}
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
