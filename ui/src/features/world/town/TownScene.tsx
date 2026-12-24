import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { nextGoal } from '../../../domain/world/economy'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound, unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { languageFor } from '../../../platform/ipc/tauri'
import { useWorldStore } from '../../../state/world/world'
import { NOTHING_COVERED, type Covered } from '../covered'
import { Glyph } from '../PixelArt'
import { Dialogue } from './Dialogue'
import { createTownEngine, type Direction, type Target, type TownEngine, type TownEvents } from './engine'
import { PlacePanel } from './PlacePanel'
import { PursePanel } from './PursePanel'
import { archetypeOf, keeperOf, regionOf, tierOf } from '../residents'
import { drawVillage, planKey, sceneryPlan } from './studio'
import { TownHud } from './TownHud'
import { usePurse } from './usePurse'

const KEYS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }
/** How long work on a building is worth watching. */
const HAMMERING_MS = 1500
const ADMIRING_MS = 1700
const NOTICE_MS = 4200
const WALKED = 'skellyspeak:town:walked'

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
const sameTarget = (a: Target | null, b: Target | null) => a?.kind === b?.kind && a?.id === b?.id

/** One village on screen. The engine moves it; this names what is there, opens what
 * the learner walks up to, and turns changes in the village into something to see. */
export function TownScene({ catalog, snapshot, village, active, now, onReady, onFailed, onLeave, onRules, onTalk }: {
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  village: VillageView
  active: boolean
  now: Date
  /** The village is drawn and moving. */
  onReady: () => void
  /** It could not be drawn at all. */
  onFailed: (error: unknown) => void
  onLeave: () => void
  onRules: () => void
  /** Goes into conversation; false when it could not be opened. */
  onTalk: (npcId: string, errand: string | null) => Promise<boolean>
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const { busy, buyItem, giveItem, upgradeBuilding } = useWorldStore()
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
  const plan = sceneryPlan(village, catalog, now)
  const key = planKey(plan)
  const sun = sunHeight(village.globeLat, village.globeLon, now)
  const discount = snapshot.upgradeDiscount
  const { near_miss: nearMiss } = catalog.behavioralShaping
  const goal = useMemo(() => {
    const next = nextGoal(village, catalog, coins, discount)
    // The rules say when a goal is close enough to mention.
    return next && next.short <= (next.cost * nearMiss.surface_when_within_percent) / 100 ? next : null
  }, [village, catalog, coins, discount, nearMiss])

  const events = useRef<TownEvents>({ near() {}, reached() {}, greeting() {}, walking() {} })
  events.current = {
    near: setNear,
    reached: setOpen,
    greeting: setGreeting,
    walking: () => { if (!walked) { localStorage.setItem(WALKED, ''); setWalked(true) } },
  }

  useLayoutEffect(() => {
    if (!canvas.current || !layer.current) return
    const made = createTownEngine({ canvas: canvas.current, layer: layer.current, events: {
      near: target => events.current.near(target), reached: target => events.current.reached(target),
      greeting: id => events.current.greeting(id), walking: () => events.current.walking(),
    } })
    const watch = new ResizeObserver(() => made.resize())
    watch.observe(canvas.current)
    setEngine(made)
    return () => { watch.disconnect(); made.dispose(); shown.current = null }
  }, [])
  useEffect(() => engine?.setSun(sun), [engine, sun])
  useEffect(() => engine?.setStill(still), [engine, still])
  useEffect(() => engine?.setActive(active), [engine, active])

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
  useEffect(() => { engine?.attend(subject, subject ? covered : NOTHING_COVERED) }, [engine, subject, covered])
  const close = useCallback(() => setOpen(null), [])
  const visit = useCallback((target: Target) => { setOpen(null); engine?.approach(target) }, [engine])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotices(waiting => waiting.slice(1)), more ? NOTICE_MS / 2 : NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, more])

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

  useEffect(() => {
    if (!active || !engine) return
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
  }, [active, engine])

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
    if (newcomer) tell(tr('{name} has moved in.', { name: newcomer.displayName }))
    await pause(still ? 0 : ADMIRING_MS)
    engine.point(newcomer ? { kind: 'villager', id: newcomer.id } : null, true)
    if (newcomer) { await pause(still ? 0 : ADMIRING_MS * 1.5); engine.point(null) }
  }

  async function buy(itemId: string, mode: 'target_language' | 'gesture_assisted') {
    const keeper = keeperOf(village)
    const result = await buyItem(village.id, itemId, mode)
    if (!result || !keeper) return
    engine?.hearts(keeper.id)
    const item = catalog.templates.shop_items.find(entry => entry.id === itemId)
    if (item) tell(tr('In your bag: {item}', { item: tr(item.label) }))
  }

  async function give(npcId: string, inventoryId: string) {
    const result = await giveItem(village.id, npcId, inventoryId)
    if (!result) return
    engine?.hearts(npcId)
    const friend = result.snapshot.villages.find(entry => entry.id === village.id)?.npcs.find(npc => npc.id === npcId)
    if (friend && result.newHeart) tell(tr('{name}: {count} hearts', { name: friend.displayName, count: friend.hearts }))
  }

  const talk = async (npcId: string, errand: string | null = null) => {
    payer.current = { kind: 'villager', id: npcId }
    setCalling(true)
    // Coming back then shows the village, with the coins flying in from whoever paid them.
    if (await onTalk(npcId, errand)) setOpen(null)
    setCalling(false)
  }
  const ask = (itemId: string) => {
    const keeper = keeperOf(village)
    if (!keeper) return
    if (keeper.languageCredits > 0) void buy(itemId, 'target_language')
    else void talk(keeper.id, itemId)
  }

  const nameOf = (target: Target): string => {
    if (target.kind === 'villager') return village.npcs.find(npc => npc.id === target.id)?.displayName ?? ''
    const building = village.buildings.find(entry => entry.slotId === target.id)
    if (!building) return ''
    return building.tier > 0 ? tr(tierOf(archetypeOf(catalog, building.archetypeId), building.tier).name) : tr('Empty plot')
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

  return <section ref={scene} className="world-scene town" aria-label={village.name}>
    <canvas ref={canvas} className="town-canvas" aria-hidden="true" onPointerDown={event => {
      unlockRewardAudio()
      if (open) { setOpen(null); engine?.attend(null) }
      engine?.walkTo(event.clientX, event.clientY)
    }} />
    <div className="town-labels"><div ref={layer} className="town-layer">
      {engine && drawn && village.buildings.map(building => {
        const target: Target = { kind: 'building', id: building.slotId }
        const ready = goal?.slotId === building.slotId && goal.short === 0
        return <div key={building.slotId} className="town-pin place" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag">{nameOf(target)}</span></button>
          {ready && !open && <span className="town-cue" aria-hidden="true"><Glyph name="hammer" scale={3} /></span>}
        </div>
      })}
      {engine && drawn && village.npcs.map(npc => {
        const target: Target = { kind: 'villager', id: npc.id }
        return <div key={npc.id} className="town-pin person" {...pinned(target)}>
          <button type="button" {...pressed(target)}><span className="name-tag" {...speech}>{npc.displayName}</span></button>
          {npc.contactId === null && greeting !== npc.id && !open && <span className="town-cue" aria-hidden="true"><Glyph name="call" scale={3} /></span>}
          {greeting === npc.id && !open && <span className="speech" {...speech}>{language.greeting.text}</span>}
        </div>
      })}
    </div></div>
    <TownHud village={village} policy={catalog.behavioralShaping} now={now} timeZone={regionOf(catalog, village).time_zone} night={darkness(sun) > 0.6} coins={coins} goal={open || building || notice ? null : goal} counterRef={counter}
      bagCount={snapshot.inventory.reduce((sum, item) => sum + item.quantity, 0)} purseOpen={open === 'purse'} onMap={onLeave} onPurse={() => setOpen(open === 'purse' ? null : 'purse')}
      onGoal={() => goal && visit({ kind: 'building', id: goal.slotId })} />
    <p className="town-notice" role="status">{notice && <span key={notice.id} className="world-chip">{notice.text}</span>}</p>
    {!open && !building && drawn && <div className="town-prompt">
      {near ? <button type="button" className="world-button primary" onClick={() => { unlockRewardAudio(); engine?.interact() }}><span className="world-key" aria-hidden="true">E</span>{labelOf(near)}</button>
        : !walked && <p className="scene-caption"><span className="by-pointer">{tr('Press where you want to walk, or use the arrow keys.')}</span><span className="by-touch">{tr('Tap where you want to walk.')}</span></p>}
    </div>}
    {host && <Dialogue key={host.id} npc={host} language={language} catalog={catalog} bag={snapshot.inventory} busy={busy || calling}
      onTalk={() => void talk(host.id)} onShelves={host.role === 'shopkeeper' ? () => setOpen({ kind: 'building', id: host.slotId }) : undefined}
      onGive={inventoryId => void give(host.id, inventoryId)} onClose={close} onCover={setCovered} />}
    {place && <PlacePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} now={now} coins={snapshot.coinBalance} discount={discount} busy={busy || calling}
      onTalk={npcId => void talk(npcId)} onAsk={ask} onPoint={itemId => void buy(itemId, 'gesture_assisted')} onBuild={() => void build(place.slotId)}
      onVisit={slotId => visit({ kind: 'building', id: slotId })} onRules={onRules} onClose={close} onCover={setCovered} />}
    {open === 'purse' && <PursePanel snapshot={snapshot} catalog={catalog} onRules={onRules} onClose={close} />}
  </section>
}
