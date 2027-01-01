import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type Ref } from 'react'
import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import { TargetText } from '../../../components/reading/TargetText'
import { translatedName } from '../../../domain/localization'
import { nextGoal } from '../../../domain/world/economy'
import { nextStep } from '../../../domain/world/next-step'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { darkness, sunHeight } from '../../../domain/world/sun'
import { overhead, talkIn, type TalkMoment } from '../../../domain/world/talk'
import { DOORWAY, hasRoom } from '../../../domain/world/interior'
import { TILE } from '../../../domain/world/town'
import { standAt, type Point } from '../../../domain/world/walker'
import { openOverlay } from '../../../domain/input/back'
import type { VillageNpcView, VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound, unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { deedsIn, lastEntry, useWorldStore, type Coming, type Errand } from '../../../state/world/world'
import { useBoardStore } from '../../../state/world/board'
import { useSkyStore } from '../../../state/world/sky'
import { NOTHING_COVERED, type Covered } from '../covered'
import { muddle } from '../art/thorns'
import { Patches } from '../Counters'
import { SpokenHere } from '../FirstWords'
import { Glyph, PixelArt } from '../PixelArt'
import { firstSight, type Sight } from './camera'
import { Dialogue } from './Dialogue'
import { createTownEngine, type Footing, type Target, type TownEngine, type TownEvents } from './engine'
import { GoalChip } from './GoalChip'
import { PaceOfferChip } from '../pace/PaceOfferChip'
import { Grounds } from './Grounds'
import { guestDay, guestsIn } from './guests'
import { raiseRoom, roomKey, roomPlan } from './interior'
import { OwnLanguage } from './OwnLanguage'
import { PlacePanel } from './PlacePanel'
import { PursePanel } from './PursePanel'
import { RoomBar, ThingCard } from './RoomSigns'
import { Said, useStays } from './Said'
import { archetypeOf, calledIn, homeOfGuest, keeperOf, placeOf, roleLabel, stuckIn, tierOf, villagersOf } from '../residents'
import { murmur, pitchOf } from '../sound/voices'
import { drawVillage, forgetVillages, planKey, sceneryPlan } from './studio'
import { ROAD, type Scenery, type SceneryPlan } from './scenery'
import { TownHud } from './TownHud'
import { useOverheard } from './useOverheard'
import { usePurse } from './usePurse'
import { useWalkingKeys } from './useWalkingKeys'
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
const FOOTING: Partial<Record<Footing, 'stone' | 'sand' | 'wood' | 'bramble'>> = { bramble: 'bramble', path: 'stone', plaza: 'stone', stairs: 'stone', cliff: 'stone', sand: 'sand', soil: 'sand', lot: 'sand', dock: 'wood' }
const HAMMER_MS = 290
/** How long it is dark on the way through a door, going in and coming out of it. */
const THRESHOLD_MS = 190

/** Who shows what was decided, by the wish. */
const WISHES_AT: Record<string, string> = { square: 'greeter-neighbor', awning: 'shopkeeper', cat: 'home-neighbor', sign: 'barista', vane: 'artisan', bed: 'gardener' }

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
const nothing = () => {}
/** What can change about a village while it is looked at. */
interface Standing { village: string; awake: boolean; places: ReadonlyMap<string, { tier: number; cleared: number }>; free: ReadonlySet<string>; /** Everybody who lives here, the ones in the brambles too. */ here: ReadonlySet<string>; wishes: string }
const standingOf = (village: VillageView): Standing => ({
  village: village.id, awake: village.awake, places: new Map(village.buildings.map(({ slotId, tier, cleared }) => [slotId, { tier, cleared }])),
  free: new Set(villagersOf(village).filter(npc => npc.free).map(npc => npc.id)), here: new Set(villagersOf(village).map(npc => npc.id)), wishes: JSON.stringify(village.wishes),
})
const sameTarget = (a: Target | null, b: Target | null) => a?.kind === b?.kind && a?.id === b?.id
/** Whoever can be met outside. Guests stay at their tables. */
const castOf = (village: VillageView) => villagersOf(village).filter(npc => npc.free).map(npc => ({ id: npc.id, slotId: npc.slotId, look: npc.look }))
const captivesOf = (village: VillageView) => stuckIn(village).map(npc => ({ id: npc.id, slotId: npc.slotId, look: npc.look }))

/** A conversation as the village shows it: with whom, what was just said, and how much of
 * the view its window hides. */
export interface HeldTalk { npcId: string; moment: TalkMoment; covered: Covered }

/** What somebody sees of a village as they leave it: the picture on the screen, and where that lies in it. Whoever comes out
 * of a building stands before its door. */
export interface Outlook { picture: HTMLCanvasElement; scenery: Scenery; sight: Sight; hero: Point }

/** One village on screen. The engine moves it; this names what is there, opens what
 * the learner walks up to, and turns changes in the village into something to see. */
export function TownScene({ catalog, snapshot, village, active, now, talk: held, outlook, onReady, onFailed, onLeave, onCloseTalk, onRules, onTalk, onWater, onIndoors, onGame }: {
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  village: VillageView
  active: boolean
  now: Date
  /** The conversation being held here, in a window that covers part of the view. */
  talk: HeldTalk | null
  /** Says what somebody sees who leaves at this moment, if there is anything. */
  outlook?: Ref<() => Outlook | null>
  /** The village is drawn and moving. */
  onReady: () => void
  /** It could not be drawn at all. */
  onFailed: (error: unknown) => void
  onLeave: () => void
  /** Closes the open village conversation when clicking outside the chat window. */
  onCloseTalk?: () => void
  onRules: () => void
  /** Goes into conversation; false when it could not be opened. */
  onTalk: (npcId: string, coming: Coming) => Promise<boolean>
  /** How near the learner is to running water, from 0 to 1. */
  onWater: (near: number) => void
  /** They have walked into a building, or out of it. */
  onIndoors?: (indoors: boolean) => void
  /** They have walked into the gym or the garden, behind the counter of the café, or among the people on the square. These are screens of their own. */
  onGame?: (game: 'gym' | 'cafe' | 'garden' | 'square') => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const { busy, buyItem, upgradeBuilding, buildOnLot, visit: activeVisit, parting, parted, refresh } = useWorldStore()
  const talking = held?.npcId ?? null
  const scene = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const counter = useRef<HTMLButtonElement>(null)
  const payer = useRef<Target | null>(null)
  const works = useRef<Promise<void> | null>(null)
  const shown = useRef<Standing | null>(null)
  /** The village as it was last drawn, to come back out to. */
  const outside = useRef<{ key: string; plan: SceneryPlan; village: VillageView; scenery?: Scenery } | null>(null)
  /** The building the learner is in, and the things there that have a name. */
  const [inside, setInside] = useState<string | null>(null)
  const [things, setThings] = useState<readonly string[]>([])
  const [thing, setThing] = useState<string | null>(null)
  const [dark, setDark] = useState(false)
  const passing = useRef(false)
  const furnished = useRef('')
  /** The last thing on record when the learner came in. Whatever they have ordered since is on the
   * counter. */
  const cameIn = useRef(0)
  /** What a place is walked up to for, where that is not simply to go in. */
  const errandAt = useRef<string | null>(null)
  /** Whoever the learner was just talking with, cleared once outdoor changes release. */
  const lastTalked = useRef<string | null>(null)
  const [engine, setEngine] = useState<TownEngine | null>(null)
  const [drawn, setDrawn] = useState(false)
  const [near, setNear] = useState<Target | null>(null)
  const [open, setOpen] = useState<Target | 'purse' | null>(null)
  const [greeting, setGreeting] = useState<string | null>(null)
  const [farewell, setFarewell] = useState<{ npcId: string; languageId: string; varietyId: string } | null>(null)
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
  const coins = usePurse({ balance: snapshot.coinBalance, engine, active: active && drawn && talking === null, payer, counter })

  const language = languageFor(village.languageId, village.varietyId)
  const phrases = useMemo(() => phrasesFor(catalog.phrasebook, village.languageId, village.varietyId), [catalog, village.languageId, village.varietyId])
  const month = now.getMonth()
  // The land around it is what the map shows.
  const holding = useSkyStore(state => state.layers.brambles) ? snapshot.overland.places : null
  // Only the season changes the scenery; the minute hand does not.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => sceneryPlan(village, catalog, now, holding), [village, catalog, month, holding])
  const key = useMemo(() => planKey(plan), [plan])
  const sun = sunHeight(village.globeLat, village.globeLon, now)
  const { onboardingStep } = snapshot.behavioralState
  const gym = useMemo(() => snapshot.villages.some(({ languageId, buildings }) => languageId === village.languageId && buildings.some(({ archetypeId }) => archetypeOf(catalog, archetypeId).role === 'gym')), [snapshot.villages, village.languageId, catalog])
  const goal = useMemo(() => nextGoal(village, catalog, coins, gym), [village, catalog, coins, gym])
  const next = useMemo(() => nextStep(village, catalog, onboardingStep, goal), [village, catalog, goal, onboardingStep])

  /** A building that can be walked into, now that nothing has it. */
  const roomAt = (slotId: string) => {
    const place = village.buildings.find(entry => entry.slotId === slotId)
    const role = place && archetypeOf(catalog, place.archetypeId).role
    return place && role && place.tier > 0 && hasRoom(role) ? { place, role, host: villagersOf(village).find(npc => npc.slotId === slotId && npc.free) } : null
  }
  /** The gym has a door like any other house, and behind it no room to walk about in. The garden has none at all: whoever goes there
   * is in the middle of it. */
  const gameAt = (slotId: string) => {
    const place = village.buildings.find(entry => entry.slotId === slotId), role = place && place.tier > 0 ? archetypeOf(catalog, place.archetypeId).role : null
    return role === 'gym' || role === 'garden' ? role : null
  }
  /** What a room looks like now, for whoever is in it. */
  const planOf = ({ role, place, host }: NonNullable<ReturnType<typeof roomAt>>) => {
    const ordered = snapshot.recentDeeds.filter(({ kind, npcId, sequence }) => kind === 'order' && npcId === host?.id && sequence > cameIn.current)
    return roomPlan(role, place, village, catalog, host, now, ordered.map(({ itemId }) => itemId).reverse())
  }
  /** Through a door: into a building, or back out in front of it. */
  async function go(to: string | null): Promise<void> {
    const room = to === null ? null : roomAt(to)
    const from = inside
    const last = outside.current
    if (!engine || passing.current || to === from || (to !== null && !room) || !last) return
    passing.current = true
    cameIn.current = snapshot.recentDeeds[0]?.sequence ?? 0
    // A goodbye that is still in the air was for the place that is being left.
    setOpen(null); setThing(null); setNear(null); setFarewell(null); setGreeting(null); setDark(true)
    playEffect({ kind: 'door' })
    const [scenery] = await Promise.all([
      room ? Promise.resolve(raiseRoom(planOf(room), village, catalog)) : drawVillage(last.plan),
      pause(still ? 0 : THRESHOLD_MS),
    ])
    if (room) {
      furnished.current = roomKey(planOf(room))
      engine.enter(scenery, room.host ? [{ id: room.host.id, slotId: room.host.slotId, look: room.host.look }] : [], 'road')
      setThings([...scenery.signs.keys()])
    } else {
      engine.enter(scenery, castOf(last.village), from === null ? 'square' : { slotId: from })
      engine.setStuck(captivesOf(last.village))
      setThings([])
    }
    setInside(to)
    setDark(false)
    onIndoors?.(to !== null)
    passing.current = false
  }

  const [away, setAway] = useState(false)
  const events = useRef<TownEvents>({ near() {}, reached() {}, greeting() {}, walking() {}, step() {}, water() {}, away() {} })
  events.current = {
    // Something that was walked up to a moment ago can come within reach only after that.
    near: target => { setNear(target); setThing(current => current === target?.id ? current : null) },
    reached: target => {
      if (talking !== null) return
      const wanted = errandAt.current === target.id
      errandAt.current = null
      if (target.kind === 'villager') { setOpen(target); return }
      if (inside === null) {
        if (target.id === ROAD) { onLeave(); return }
        const game = gameAt(target.id)
        // Whoever wants to see how the garden could grow gets its plans instead.
        if (onGame && game && !(wanted && game === 'garden')) { payer.current = target; playEffect({ kind: game === 'gym' ? 'door' : 'open' }); onGame(game); return }
        if (roomAt(target.id) && !wanted) void go(target.id); else setOpen(target)
        return
      }
      if (target.id === DOORWAY) void go(null)
      // The guest book is where the first words are, and the shelf is what the shop is for.
      else if (target.id === 'book' || catalog.templates.shop_items.some(item => item.id === target.id)) setOpen({ kind: 'building', id: inside })
      else setThing(target.id)
    },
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
    return () => { watch.disconnect(); made.dispose(); shown.current = null; forgetVillages() }
  }, [])
  useImperativeHandle(outlook, () => () => {
    const [picture, now, scenery] = [canvas.current, engine?.seen(), outside.current?.scenery]
    if (!picture) return null
    if (now) return { picture, ...now }
    const door = scenery?.map.plots.find(plot => plot.slotId === inside)?.stop
    if (!scenery || !door) return null
    const [ratio, hero] = [window.devicePixelRatio || 1, standAt(door)], screen = { width: Math.round(picture.clientWidth * ratio), height: Math.round(picture.clientHeight * ratio) }
    return { picture, scenery, hero, sight: firstSight(screen, ratio, { width: scenery.map.width * TILE, height: scenery.map.height * TILE }, scenery.whole, { x: hero.x, y: hero.y - 12 }, scenery.high) }
  }, [engine, inside])
  useEffect(() => engine?.setSun(sun), [engine, sun])
  useEffect(() => engine?.setStill(still), [engine, still])
  // As soon as its square is open people come together there, and one of them may be looked for.
  const gathers = onGame !== undefined && village.buildings.some(({ archetypeId, tier }) => tier > 0 && archetypeOf(catalog, archetypeId).role === 'plaza')
  useEffect(() => engine?.setPassers(gathers), [engine, gathers])
  // Behind a window that hides all of it, nothing has to be drawn.
  const unseen = held?.covered.whole === true
  useEffect(() => engine?.setActive(active && !unseen), [engine, active, unseen])

  // Draw the village whenever something in it changed, and show what did.
  const stuck = useMemo(() => stuckIn(village), [village])
  const latest = useRef({ village, plan, talking, onReady, onFailed })
  latest.current = { village, plan, talking, onReady, onFailed }
  useEffect(() => {
    // Whatever changes while the learner is inside or talking waits until they are back outside in the village.
    if (!engine || inside !== null || talking !== null || outside.current?.key === key) return
    let gone = false
    const { village: current, plan: wanted } = latest.current
    const before = shown.current
    shown.current = standingOf(current)
    outside.current = { key, plan: wanted, village: current }
    const [cast, captives] = [castOf(current), captivesOf(current)]
    if (before?.village !== current.id) {
      drawVillage(wanted).then(scenery => {
        if (gone) return
        outside.current!.scenery = scenery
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
    const freed = villagersOf(current).filter(npc => npc.free && !before.free.has(npc.id))
    const recentTalker = lastTalked.current
    lastTalked.current = null
    const giver: Target | 'hero' = payer.current ?? 'hero'
    const own = recentTalker ? current.npcs.find(npc => npc.id === recentTalker)?.slotId : undefined
    // If thorns are about to let go somewhere else than where a talk was just held, look over there as they release.
    let glanceTimer: ReturnType<typeof setTimeout> | undefined
    if (letGo && recentTalker !== null && letGo.slotId !== own) {
      const targetPerson = current.npcs.find(npc => npc.slotId === letGo.slotId)
      if (targetPerson) engine.point({ kind: 'villager', id: targetPerson.id }, true)
      if (letGo.tier === 0) {
        const name = tr(tierOf(archetypeOf(catalog, letGo.archetypeId), 1).name)
        tell(tr('{place}: {count} patches of brambles left', { place: name, count: letGo.thorns - letGo.cleared }), true)
      }
      glanceTimer = setTimeout(() => engine.point(null), GLANCE_MS)
    }
    // What was accrued during the talk flies over as a drop, and only then does anything let go.
    const landed = letGo && works.current === null ? new Promise<void>(done => engine.pour(letGo.slotId, giver, () => { playEffect({ kind: 'drip' }); done() })) : works.current
    void Promise.all([drawVillage(wanted), landed]).then(([scenery]) => {
      if (gone) return
      outside.current!.scenery = scenery
      if (letGo) { engine.open(scenery, letGo.slotId); playEffect({ kind: 'bloom' }) }
      else engine.finish(scenery, built?.slotId ?? (decided && current.npcs.find(npc => npc.templateNpcId === WISHES_AT[decided.id])?.slotId) ?? current.buildings[0].slotId)
      if (decided && !letGo) playEffect({ kind: 'bloom' })
      engine.setStuck(captives)
      engine.setCast(cast, freed.map(npc => npc.id))
      if (!before.places.size || freed.length === 0) return
      for (const { id } of freed) engine.hearts(id)
      if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
      if (current.awake && !before.awake) tell(tr('{village} is awake.', { village: current.name }))
      for (const npc of freed) {
        const name = calledIn(current.languageId, npc, tr.locale)
        // Whoever comes with a new building was never held by anything.
        tell(before.here.has(npc.id) ? tr('The brambles let go of {name}.', { name }) : tr('{name} has moved in.', { name }), true)
      }
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true; if (glanceTimer) clearTimeout(glanceTimer) }
  }, [engine, village.id, key, inside, talking]) // eslint-disable-line react-hooks/exhaustive-deps

  // If the learner closed a chat while still inside a room (like the welcome center) and accrued
  // outdoor thorn progress, nudge them to step outside to watch the thorns clear.
  const wasTalking = useRef(false)
  useEffect(() => {
    const justClosed = wasTalking.current && talking === null
    wasTalking.current = talking !== null
    if (!justClosed || inside === null || !shown.current) return
    const before = shown.current
    const hasPendingThorns = village.buildings.some(({ slotId, tier, cleared }) => {
      const prev = before.places.get(slotId)
      return prev !== undefined && ((tier > 0 && prev.tier === 0) || (tier === 0 && cleared > prev.cleared))
    })
    if (hasPendingThorns) tell(tr('Step outside to push back the brambles.'), true)
  }, [talking, inside, village.buildings, tell, tr])

  // A room changes while somebody is in it: a box comes, a cat moves in, the shelf fills.
  const room = inside === null ? null : roomAt(inside)
  /** Who sits at the tables, first the two who talk with each other. */
  const guests = room ? guestsIn(village, room.place.slotId) : []
  const furnishing = room && planOf(room)
  const furniture = furnishing && roomKey(furnishing)
  useEffect(() => {
    if (!engine || !furnishing || !furniture || furnished.current === furniture) return
    furnished.current = furniture
    const scenery = raiseRoom(furnishing, village, catalog)
    engine.refit(scenery)
    setThings([...scenery.signs.keys()])
  }, [engine, furniture]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Whether somebody is in the room that the learner is in: whoever it belongs to, or somebody at a table. */
  const isHere = (npcId: string) => room !== null && (room.host?.id === npcId || guests.some(({ id }) => id === npcId))
  // The back button of a phone, and Escape, lead out of a building before they lead anywhere else.
  const leaveRoom = useRef(() => {})
  leaveRoom.current = () => void go(null)
  useEffect(() => inside !== null && talking === null ? openOverlay(() => leaveRoom.current()) : undefined, [inside, talking])
  // Outside in the village with no panel open, Escape returns to the overland map.
  const leaveVillage = useRef(onLeave)
  leaveVillage.current = onLeave
  useEffect(
    () => active && inside === null && open === null && talking === null ? openOverlay(() => leaveVillage.current()) : undefined,
    [active, inside, open, talking],
  )

  // With a new day other people have come to the café, and only the app knows who.
  const day = guestDay(now)
  const today = useRef(day)
  useEffect(() => { if (today.current !== day) { today.current = day; void refresh() } }, [day, refresh])

  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  const subject = open === 'purse' ? null : open
  // Going into a conversation, the learner joins whoever it is with and the camera keeps
  // the two of them clear of its window.
  useEffect(() => {
    if (talking !== null) {
      payer.current = { kind: 'villager', id: talking }
      lastTalked.current = talking
      setOpen(null)
      engine?.join({ kind: 'villager', id: talking })
    }
  }, [engine, talking])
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
  /** Walks to somebody or something, out of a building if need be. `wanted` has whatever a place is
   * there for opened at its door, instead of going in. */
  const visit = async (target: Target, wanted = false) => {
    setOpen(null)
    const here = inside === null || (target.kind === 'building' ? things.includes(target.id) : isHere(target.id))
    if (inside !== null && target.id === inside) { setOpen(target); return }
    if (!here) await go(null)
    if (wanted) errandAt.current = target.id
    engine?.approach(target)
  }

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotices(waiting => waiting.slice(1)), more ? NOTICE_MS / 2 : NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, more])

  // Whoever the learner has just walked away from says goodbye, in their own words, unless the two
  // of them have done that already.
  useEffect(() => {
    if (!active || !drawn || parting?.villageId !== village.id) return
    parted()
    engine?.hearts(parting.npcId)
    if (deedsIn(snapshot, parting.conversationId).at(0)?.kind === 'goodbye') return
    setFarewell({ npcId: parting.npcId, languageId: parting.languageId, varietyId: parting.varietyId })
    const host = village.npcs.find(npc => npc.id === parting.npcId)
    const byePhrases = phrasesFor(catalog.phrasebook, parting.languageId, parting.varietyId) ?? phrases
    if (host && byePhrases) murmur(pitchOf(catalog, village, host), byePhrases.farewell.text)
  }, [active, drawn, engine, parting, parted, snapshot, village, catalog, phrases])
  useEffect(() => {
    if (farewell === null) return
    const timer = setTimeout(() => setFarewell(null), FAREWELL_MS)
    return () => clearTimeout(timer)
  }, [farewell])

  // A visit that got as far as its goodbye is news once the learner is back, and so is a heart.
  const known = useRef(lastEntry(snapshot))
  useEffect(() => {
    if (!active || !drawn || talking !== null) return
    const since = known.current
    known.current = lastEntry(snapshot)
    for (const { sequence, villageId, metadata } of snapshot.recentLedger) {
      const host = sequence > since && villageId === village.id ? village.npcs.find(npc => npc.id === metadata.npcId) : undefined
      const name = host && calledIn(village.languageId, host, tr.locale)
      if (name && metadata.kind === 'visitFinished') tell(tr('You finished a visit with {name}.', { name }), true)
      if (name && metadata.kind === 'newHeart') tell(tr('{name}: {count} hearts', { name, count: Number(metadata.heart) }), true)
    }
  }, [active, drawn, talking, snapshot, village, tell, tr])

  // Being offered the next level of the language is news as well.
  const offered = useRef(village.nextDifficulty)
  useEffect(() => {
    const { nextDifficulty } = village
    if (!active || !drawn || talking !== null || nextDifficulty === offered.current) return
    offered.current = nextDifficulty
    if (!nextDifficulty) return
    tell(tr('New level: {level}', { level: tr(difficultyLabel(nextDifficulty)) }), true)
    if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
  }, [active, drawn, talking, village, tell, tr])

  useWalkingKeys(active && talking === null ? engine : null, scene, leaveRoom)

  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)

  async function build(slotId: string) {
    if (!engine) return
    // Close the plan and watch, from outside: the drawing is ready, so only what the learner does takes time.
    setOpen(null)
    if (inside !== null) await go(null)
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

  async function buildLot(slotId: string, archetypeId: string) {
    if (!engine) return
    setOpen(null)
    if (inside !== null) await go(null)
    setBuilding(slotId)
    engine.point({ kind: 'building', id: slotId }, true)
    engine.work(slotId)
    works.current = pause(still ? 0 : HAMMERING_MS)
    const hammering = setInterval(() => playEffect({ kind: 'hammer' }), HAMMER_MS)
    void works.current.then(() => clearInterval(hammering))
    const result = await buildOnLot(village.id, slotId, archetypeId)
    if (!result) { engine.work(null); engine.point(null); setBuilding(null); works.current = null; return }
    await works.current
    works.current = null
    if (scene.current) playRewardSound({ kind: 'milestone' }, scene.current)
    await pause(still ? 0 : ADMIRING_MS)
    setBuilding(null)
    engine.point(null, true)
  }

  /** Pointing at the shelf. Asking for something is a talk. */
  async function buy(itemId: string) {
    const keeper = keeperOf(village)
    const result = await buyItem(village.id, itemId, 'gesture_assisted')
    if (!result || !keeper) return
    engine?.hearts(keeper.id)
    playEffect({ kind: 'bought' })
    const item = catalog.templates.shop_items.find(entry => entry.id === itemId)
    if (item) tell(tr('In your bag: {item}', { item: tr(item.label) }))
  }

  const talk = async (npcId: string, errand: Errand | null = null, languageId?: string) => {
    payer.current = { kind: 'villager', id: npcId }
    setCalling(true)
    const host = village.npcs.find(npc => npc.id === npcId)
    // Stay where the learner actually is: talking to somebody outside stays outside, and talking
    // inside their room stays inside. Only asking for a shop shelf item steps up to the counter.
    let within = host !== undefined && inside === host.slotId
    if (host && !within) {
      if (errand?.kind === 'ask' && host.room && roomAt(host.slotId)) { await go(host.slotId); within = true } else if (inside !== null) await go(null)
    }
    // Coming back then shows the village, with the coins flying in from whoever paid them.
    if (await onTalk(npcId, { inside: within, errand, ...(languageId ? { languageId } : {}) })) setOpen(null)
    setCalling(false)
  }
  const ask = (itemId: string) => {
    const keeper = keeperOf(village)
    if (keeper) void talk(keeper.id, { kind: 'ask', item: itemId })
  }

  /** Where a guest is at home, as the reader calls the place. */
  const homeName = (npc: VillageNpcView) => { const home = homeOfGuest(catalog, npc); return home ? translatedName(tr.locale, home.label) : '' }
  const nameOf = (target: Target): string => {
    if (target.kind === 'villager') { const npc = village.npcs.find(entry => entry.id === target.id); return npc ? calledIn(village.languageId, npc, tr.locale) : '' }
    const building = village.buildings.find(entry => entry.slotId === target.id)
    return building ? tr(tierOf(archetypeOf(catalog, building.archetypeId), building.tier).name) : ''
  }
  const labelOf = (target: Target) => target.kind === 'villager' ? tr('Talk to {name}', { name: nameOf(target) })
    : target.id === DOORWAY ? tr('Go out') : target.id === ROAD ? (village.kind === 'village' ? tr('Leave {village}', { village: village.name }) : tr('World map')) : roomAt(target.id) || gameAt(target.id) ? tr('Enter {name}', { name: nameOf(target) }) : tr('Look at: {place}', { place: nameOf(target) })
  const { varietyId } = village
  const talkLanguage = (talking !== null && activeVisit?.npcId === talking ? languageFor(activeVisit.languageId, activeVisit.varietyId) : null) ?? language
  const talkVarietyId = talking !== null && activeVisit?.npcId === talking ? activeVisit.varietyId : varietyId
  /** The card of a word is open in something that was said here. */
  const [looked, setLooked] = useState(false)
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: setLooked }), [])
  const overheard = useStays(useOverheard(guests.length, phrases, active && drawn && inside !== null && talking === null && !open), looked)
  const [greets, takesLeave] = [useStays(greeting, looked), useStays(farewell, looked)]
  /** What somebody at a table is just saying to somebody else there. */
  const heardFrom = (npcId: string) => overheard && guests[overheard.guest]?.id === npcId ? overheard : null
  /** What somebody here calls a thing, and what that means. */
  const wordFor = (id: string) => {
    const known = phrases?.things[id]
    if (known) return { text: known.text, romanized: known.romanized, meaning: tr(known.meaning) }
    const [item, line] = [catalog.templates.shop_items.find(entry => entry.id === id), phrases?.goods[id]]
    return item && line ? { text: line.text, romanized: line.romanized, meaning: tr(item.label) } : null
  }
  const pinned = (target: Target) => ({
    ref: (element: HTMLElement | null) => { engine?.pin(target, element) },
    // An open card names its own subject, and what is being built has no name until it stands there.
    'data-near': sameTarget(target, near) && !sameTarget(target, subject) && building !== target.id ? '' : undefined,
  })
  const pressed = (target: Target, label = labelOf(target), goal = target) => ({
    'aria-label': label,
    // During a talk nobody can be walked up to. What is said in it can still be looked into.
    inert: talking !== null,
    onClick: () => { unlockRewardAudio(); void visit(goal) },
    onPointerEnter: () => engine?.point(target),
    onPointerLeave: () => engine?.point(null),
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.currentTarget.matches(':focus-visible')) engine?.point(target, true) },
    onBlur: () => engine?.point(null),
  })
  const host = subject?.kind === 'villager' ? village.npcs.find(npc => npc.id === subject.id) : undefined
  const place = subject?.kind === 'building' ? village.buildings.find(entry => entry.slotId === subject.id) : undefined

  // Only one of them speaks at a time; when the whole village is covered, none of it is drawn.
  const moment = useStays(held && !unseen && doing !== 'recording' ? held.moment : null, looked), said = moment && overhead(moment)
  /** Something is being opened or built. Nothing else asks for attention meanwhile. */
  const busyHere = building !== null

  return <section ref={scene} className="world-scene town" aria-label={village.name} data-talking={talking === null ? undefined : ''} inert={!active}>
    <Grounds canvas={canvas} engine={engine} onPress={(x, y) => {
      if (talking !== null) { onCloseTalk?.(); return }
      if (open) { setOpen(null); engine?.attend(null) }
      engine?.walkTo(x, y)
    }} onZoomOut={() => {
      if (talking !== null) return false
      setOpen(null)
      if (inside !== null) void go(null)
      else onLeave()
      return true
    }}><LookingUpContext value={lookingUp}><div className="town-labels"><div ref={layer} className="town-layer">
      {engine && inside !== null && things.map(id => {
        const target: Target = { kind: 'building', id }
        const word = wordFor(id)
        if (id !== DOORWAY && !word) return null
        return <div key={id} className={id === DOORWAY ? 'town-pin place way-out' : 'town-pin place thing'} {...pinned(target)}>
          {/* What it is called stands on the key that leads there. Its words open on the card that comes then. */}
          <button type="button" {...pressed(target, word ? `${word.text}: ${word.meaning}` : tr('Go out'))}><span className="name-tag">{word ? <><SpokenHere language={language.code} variety={varietyId}><TargetText text={word.text} interactive={false} /></SpokenHere><small>{[word.romanized, word.meaning].filter(Boolean).join(' · ')}</small></> : tr('Go out')}</span></button>
        </div>
      })}
      {engine && drawn && inside === null && (
        <div key={ROAD} className="town-pin place way-out" {...pinned({ kind: 'building', id: ROAD })}>
          <button type="button" {...pressed({ kind: 'building', id: ROAD }, village.kind === 'village' ? tr('Leave {village}', { village: village.name }) : tr('World map'))}><span className="name-tag">{village.kind === 'village' ? tr('Leave village') : tr('World map')}</span></button>
        </div>
      )}
      {engine && drawn && inside === null && village.buildings.filter(({ tier, archetypeId }) => tier > 0 && archetypeId !== 'camp').map(building => {
        const target: Target = { kind: 'building', id: building.slotId }
        const ready = goal?.slotId === building.slotId && goal.short === 0
        return <div key={building.slotId} className="town-pin place" {...pinned(target)}>
          <button type="button" data-role={archetypeOf(catalog, building.archetypeId).role} {...pressed(target)}><span className="name-tag">{nameOf(target)}</span>
            {ready && !open && !busyHere && <span className="town-cue" aria-hidden="true"><Glyph name="hammer" scale={3} /></span>}</button>
        </div>
      })}
      {engine && drawn && village.npcs.filter(npc => inside === null ? !npc.guest : isHere(npc.id)).map(npc => {
        const target: Target = { kind: 'villager', id: npc.id }
        const blocked = !npc.free ? placeOf(village, npc) : undefined
        const from = homeName(npc)
        const heard = heardFrom(npc.id)
        // From somebody the learner has not talked with yet, only a jumble of letters comes through the brambles.
        const calm = greets === null && !open && !busyHere && talking === null
        const muddled = calm && blocked && npc.visits === 0 && inside === null && !sameTarget(target, near)
        const calls = calm && !muddled && !npc.guest && (npc.visits === 0 || (inside === null && npc.asks))
        const statusTag = blocked || npc.guest
          ? null
          : talkIn(npc, inside !== null).open
            ? tr('Talking')
            : npc.asks
              ? tr('Has a question')
              : village.kind === 'village'
                ? roleLabel(npc.templateNpcId, tr)
                : null
        return <div key={npc.id} className={npc.guest ? 'town-pin person guest' : 'town-pin person'} {...pinned(target)}>
          <button type="button" {...pressed(target, npc.guest ? tr('{name}, a guest from {place}', { name: nameOf(target), place: from }) : labelOf(target))}><span className="name-tag"><OwnName lang={npc.guest ? undefined : language.languageTag} dir={npc.guest ? 'auto' : language.direction}>{npc.displayName}</OwnName>{npc.romanizedName && <small>{npc.romanizedName}</small>}{npc.guest && <small>{from}</small>}{statusTag && <small>{statusTag}</small>}{blocked && <Patches gone={blocked.cleared} all={blocked.thorns} />}</span>
            {calls && <span className="town-cue" aria-hidden="true"><Glyph name="call" scale={3} /></span>}</button>
          {heard && <Said key={heard.nth} line={heard.phrase} meaning={tr(heard.phrase.meaning)} language={language} varietyId={varietyId} />}
          {inside === null && talking === null && !open && blocked && blocked.thorns > 0 && <BrambleBar gone={blocked.cleared} all={blocked.thorns} />}
          {muddled && <span className="speech muddle" style={{ '--label-turn': stuck.indexOf(npc) } as CSSProperties} aria-hidden="true"><PixelArt art={muddle(stuck.indexOf(npc) * 7 + 3)} /></span>}
          {talking !== null ? !unseen && talking === npc.id && (doing === 'puzzled' ? <span className="speech"><Glyph name="puzzled" scale={3} /></span> : said?.theirs ? <Said key={moment!.theirs!.turn} talk line={{ text: said.theirs, romanized: null }} language={talkLanguage} varietyId={talkVarietyId} /> : doing === 'thinking' && <span className="speech"><Pondering /></span>)
            : takesLeave?.npcId === npc.id ? (() => {
                const byeLang = languageFor(takesLeave.languageId, takesLeave.varietyId) ?? language
                const byePhrases = phrasesFor(catalog.phrasebook, takesLeave.languageId, takesLeave.varietyId) ?? phrases
                return !open && byePhrases ? <Said line={byePhrases.farewell} language={byeLang} varietyId={takesLeave.varietyId} /> : null
              })()
            : greets === npc.id && !open && <Said line={language.greeting} language={language} varietyId={varietyId} />}
        </div>
      })}
      {engine && held && <div className="town-pin person hero" ref={engine.pinHero}>
        {!unseen && (doing === 'recording' ? <span className="speech"><Glyph name="voice" /></span> : said?.mine && <Said key={moment!.mine!.turn} talk line={{ text: said.mine, romanized: null }} language={talkLanguage} varietyId={talkVarietyId} />)}
      </div>}
    </div></div></LookingUpContext></Grounds>
    <TownHud village={village} catalog={catalog} now={now} timeZone={village.timeZone} night={darkness(sun) > 0.6} coins={coins} counterRef={counter}
      bagCount={snapshot.inventory.reduce((sum, item) => sum + item.quantity, 0)} purseOpen={open === 'purse'} busy={talking !== null} onMap={onLeave} onPurse={() => setOpen(open === 'purse' ? null : 'purse')} />
    {village.pace.offer && !open && !building && !notice && talking === null
      ? <PaceOfferChip pace={village.pace} offer={village.pace.offer} />
      : next && !open && !building && !notice && talking === null && !(inside !== null && next.kind === 'talk' && next.npcId === room?.host?.id) && <GoalChip step={next} village={village} onGo={target => void visit(target, next.kind !== 'talk')} />}
    {room && talking === null && !open && <RoomBar role={room.role} place={nameOf({ kind: 'building', id: inside! })} onOut={() => void go(null)} onMore={() => setOpen({ kind: 'building', id: inside! })} onServe={onGame && room.role === 'cafe' ? () => onGame('cafe') : undefined} />}
    <p className="town-notice" role="status">{notice && <span key={notice.id} className="world-chip">{notice.text}</span>}</p>
    {drawn && inside === null && <OwnLanguage village={village} language={translatedName(tr.locale, language.name)} open={catalog.regions.open_languages} />}
    {away && !open && talking === null && <button type="button" className="world-button town-back" onClick={() => engine?.lookBack()}><Glyph name="home" />{tr('Back to where you are')}</button>}
    {!open && !building && drawn && talking === null && !away && <div className="town-prompt">
      {thing !== null && wordFor(thing) ? <ThingCard key={thing} word={wordFor(thing)!} language={language} varietyId={village.varietyId} />
        : near && (inside === null || near.kind === 'villager') ? <button type="button" className="world-button primary" onClick={() => { unlockRewardAudio(); engine?.interact() }}><span className="world-key" aria-hidden="true">E</span>{labelOf(near)}</button>
        : !walked && <p className="scene-caption"><span className="by-pointer">{tr('Click to walk, or use the arrow keys.')}</span><span className="by-touch">{tr('Tap where you want to walk.')}</span></p>}
    </div>}
    {host && <Dialogue key={host.id} npc={host} inside={inside === host.slotId} village={village} now={now} language={language} welcome={host.role === 'guide' && host.visits === 0 && !talkIn(host, inside === host.slotId).open ? phrases?.welcome : undefined} catalog={catalog} bag={snapshot.inventory} busy={busy || calling}
      onTalk={langId => void talk(host.id, null, langId)} onOffer={(item, langId) => void talk(host.id, { kind: 'give', item }, langId)} onShelves={host.role === 'shopkeeper' ? () => setOpen({ kind: 'building', id: host.slotId }) : undefined}
      onWords={host.role === 'guide' ? () => setOpen({ kind: 'building', id: host.slotId }) : undefined}
      onClose={close} onCover={setCovered} />}
    {place && (archetypeOf(catalog, place.archetypeId).role === 'welcome' && place.tier > 0
      ? <WelcomePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} busy={busy || calling}
          onTalk={npcId => void talk(npcId)} onBuild={() => void build(place.slotId)} onVisit={target => void visit(target, true)} onClose={close} onCover={setCovered} />
      : <PlacePanel key={place.slotId} building={place} village={village} catalog={catalog} language={language} phrases={phrases} now={now} coins={snapshot.coinBalance} busy={busy || calling}
          inside={inside === place.slotId} onTalk={npcId => void talk(npcId)} onAsk={ask} onPoint={itemId => void buy(itemId)} onBuild={() => void build(place.slotId)}
          onBuildLot={archetypeId => void buildLot(place.slotId, archetypeId)}
          onVisit={target => void visit(target, true)} onRules={onRules}
          onFind={onGame && (() => { payer.current = subject; close(); onGame('square') })}
          onBoard={village.awake ? () => { close(); useBoardStore.getState().show() } : undefined}
          onClose={close} onCover={setCovered} />)}
    {open === 'purse' && <PursePanel snapshot={snapshot} catalog={catalog} onRules={onRules}
      onBoard={village.awake ? () => { close(); useBoardStore.getState().show() } : undefined}
      onClose={close} />}
    <div className="town-threshold" data-dark={dark ? '' : undefined} aria-hidden="true" />
  </section>
}

/** Three dots that take turns, while somebody works out what to say. */
const Pondering = () => <span className="pondering" aria-hidden="true"><i /><i /><i /></span>

/** Always-visible bramble clearing bar under a blocked villager/place in town, matching Patches (cleared/total). */
function BrambleBar({ gone, all }: { gone: number; all: number }) {
  return <span className="town-bramble-bar" aria-hidden="true">
    <Glyph name="thorn" scale={1} />
    <span className="town-bramble-track">
      {Array.from({ length: all }, (_, index) => (
        <span key={index} className="town-bramble-pip" data-cleared={index < gone ? '' : undefined} />
      ))}
    </span>
    <span className="town-bramble-count">{gone}/{all}</span>
  </span>
}
