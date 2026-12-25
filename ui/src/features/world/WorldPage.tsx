import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { languageLabel } from '../../domain/language/language-label'
import { darkness, sunHeight } from '../../domain/world/sun'
import type { CreateVillageInput, VillageView } from '../../generated/contracts'
import { languageFor } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { practise } from '../../state/settings/practised-language'
import { useSettingsStore } from '../../state/settings/settings'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useWorldStore, type Coming } from '../../state/world/world'
import { GlobeScene, type GlobeHandle } from './globe/GlobeScene'
import { Passage, type Heading, type PassageHandle } from './Passage'
import { whereSpoken } from './residents'
import { playEffect } from '../../platform/audio/world/world-sound'
import { useWorldSound } from './sound/useWorldSound'
import { TownScene, type HeldTalk } from './town/TownScene'
import { Trouble } from './Trouble'
import { useLanguageChoice } from './useLanguageChoice'
import { WorldRules } from './WorldRules'

/** Somewhere to be: a village, or the map, risen from the region `from` and with the
 * plan for `showing` open. */
type Destination = { kind: 'globe'; from: string | null; showing?: string } | { kind: 'town'; villageId: string }
/** What is on screen. `turn` counts arrivals, so going back to the map always
 * finds it fresh rather than where the last flight left it. */
type Scene = { turn: number } & Destination

const MINUTE = 60_000

/** The home screen: the map of the world, and the villages on it. Only one of them
 * is ever drawn; clouds close over the change from one to the other. */
export default function WorldPage({ active, talk: held = null, onTalk, clock }: {
  active: boolean
  /** The conversation being held in the village, for as long as its window is open. */
  talk?: HeldTalk | null
  /** Opens the window for a villager's conversation. */
  onTalk: (conversationId: string) => Promise<void>
  /** The time everywhere in the village; reviews and tests set their own. */
  clock?: () => Date
}) {
  const tr = useI18n()
  const { catalog, snapshot, busy, error, bound, load, refresh, settleIn, foundVillage, talkTo, endVisit, headTo, report, dismissError } = useWorldStore()
  const practising = useSettingsStore(state => state.settings?.target_language ?? null)
  const passage = useRef<PassageHandle>(null)
  const globe = useRef<GlobeHandle | null>(null)
  const arrived = useRef<(() => void) | null>(null)
  const travelling = useRef(false)
  const read = useRef(clock ?? (() => new Date()))
  read.current = clock ?? read.current
  const [scene, setScene] = useState<Scene | null>(null)
  const [now, setNow] = useState(() => read.current())
  const [rules, setRules] = useState(false)
  // A scene that cannot be drawn is a fault of ours: the page boundary reports it.
  const [broken, setBroken] = useState<{ error: unknown } | null>(null)
  if (broken) throw broken.error

  // Coming back from another page shows what has been earned there.
  useEffect(() => {
    if (!active) return
    setNow(read.current())
    if (useWorldStore.getState().snapshot) void refresh()
    else void load()
  }, [active, load, refresh])
  // The last thing said is often judged only once the learner is back outside, and paid then.
  const effort = useVisibleEffort().value
  const here = useRef(active)
  here.current = active
  useEffect(() => { if (here.current) void refresh() }, [refresh, effort?.partnerUnderstood, effort?.revisionsSent])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(read.current()), MINUTE)
    return () => clearInterval(timer)
  }, [active])

  const headingFor = useCallback((village: VillageView): Heading => {
    const language = languageFor(village.languageId, village.varietyId)
    return {
      name: village.name,
      language: language ? { text: languageLabel(language, tr.locale), tag: tr.browserLocale } : null,
      night: darkness(sunHeight(village.globeLat, village.globeLon, read.current())) > 0.6,
    }
  }, [tr])

  const home = snapshot?.villages.find(village => village.id === snapshot.activeVillageId) ?? null
  const village = scene?.kind === 'town' ? snapshot?.villages.find(entry => entry.id === scene.villageId) : undefined
  useEffect(() => {
    if (!snapshot || scene) return
    setScene({ turn: 0, ...(home ? { kind: 'town', villageId: home.id } : { kind: 'globe', from: null }) })
  }, [snapshot, scene, home])

  const ready = useCallback(() => {
    if (arrived.current) arrived.current()
    else void passage.current?.clear()
  }, [])
  /** Close the clouds, change the scene behind them, and part them once the new
   * one is drawn. `settled` may still send the learner somewhere else. */
  const travel = useCallback(async (heading: Heading, settled: () => Promise<Destination>, over?: string) => {
    if (travelling.current) return
    travelling.current = true
    playEffect({ kind: 'clouds' })
    if (over) globe.current?.dive(over)
    const [to] = await Promise.all([settled(), passage.current?.cover(heading)])
    const drawn = new Promise<void>(done => { arrived.current = done })
    setScene(from => ({ turn: (from?.turn ?? 0) + 1, ...to }))
    await drawn
    arrived.current = null
    await passage.current?.clear()
    travelling.current = false
  }, [])

  const enter = useCallback((villageId: string) => {
    const village = useWorldStore.getState().snapshot?.villages.find(entry => entry.id === villageId)
    if (village) void travel(headingFor(village), async () => {
      if (!await settleIn(villageId)) return { kind: 'globe', from: village.regionId }
      // What they speak here is what the rest of the app is about now.
      await practise(village.languageId, village.varietyId)
      return { kind: 'town', villageId }
    }, village.regionId)
  }, [headingFor, settleIn, travel])
  const found = useCallback(async (input: CreateVillageInput) => {
    const village = await foundVillage(input)
    if (village) enter(village.id)
  }, [foundVillage, enter])
  /** Where there is no village yet, its language can be learned all the same. */
  const learn = useCallback((language: string, variety: string) => void practise(language, variety).then(() => useNavigationStore.getState().openConversation('chat')), [])
  /** Up to the map, over the village or over somewhere else to settle. */
  const leave = useCallback((village: VillageView, showing?: string) => {
    void travel({ ...headingFor(village), name: tr('World map'), language: null }, async () => ({ kind: 'globe', from: showing ?? village.regionId, showing }))
  }, [headingFor, travel, tr])

  // Another screen may ask for a village by name, to walk home to it.
  useEffect(() => {
    if (!active || !bound || !scene) return
    headTo(null)
    if (scene.kind !== 'town' || scene.villageId !== bound) enter(bound)
  }, [active, bound, scene, headTo, enter])

  // Choosing a language from here goes where it is spoken: to the learner's own
  // village, the last one they were in, or to a place they could settle.
  useLanguageChoice(active, (language, variety) => {
    if (!catalog || !snapshot || !scene || travelling.current || village?.languageId === language) return
    const own = snapshot.villages.find(entry => entry.languageId === language)
    if (own) { enter(own.id); return }
    const { regions, open_languages: opened } = catalog.regions
    const open = regions.filter(region => opened.includes(region.default_language))
    const free = open.filter(region => !snapshot.villages.some(entry => entry.regionId === region.id))
    const place = whereSpoken(free, language, variety) ?? whereSpoken(open, language, variety)
    // Nowhere speaks it yet, so there is nowhere to go.
    if (!place) return
    if (village) leave(village, place.id)
    else if (scene.kind === 'globe') setScene({ ...scene, showing: place.id })
  })

  async function talk(villageId: string, npcId: string, coming: Coming): Promise<boolean> {
    const opened = await talkTo(villageId, npcId, coming)
    if (!opened) return false
    try {
      await onTalk(opened.conversationId)
      return true
    } catch (reason) {
      endVisit()
      report(reason)
      return false
    }
  }

  const [water, setWater] = useState(0)
  /** The turn at which the learner went into a building, as long as they are in there. */
  const [indoors, setIndoors] = useState<number | null>(null)
  useWorldSound({ active, catalog, village: village ?? null, now, water, talking: held !== null, indoors: indoors !== null && indoors === scene?.turn })

  const failed = useCallback((reason: unknown) => setBroken({ error: reason }), [])
  const hold = useCallback((handle: GlobeHandle | null) => { globe.current = handle }, [])
  // Every button here is a wooden one.
  const pressed = (event: MouseEvent) => { if ((event.target as Element).closest('.world-button, .town-pin > button')) playEffect({ kind: 'press' }) }
  return <div className="world-page" onClickCapture={pressed}>
    {catalog && snapshot && scene?.kind === 'globe' && <GlobeScene key={scene.turn} catalog={catalog} snapshot={snapshot} busy={busy} active={active} now={now} language={practising}
      arriving={scene.from} showing={scene.showing ?? null} onReady={ready} onFailed={failed} onVisit={enter} onFound={input => void found(input)} onLearn={learn} onRules={() => setRules(true)} handle={hold} />}
    {catalog && snapshot && village && <TownScene key={scene!.turn} catalog={catalog} snapshot={snapshot} village={village} active={active} now={now} talk={held}
      onReady={ready} onFailed={failed} onLeave={() => leave(village)} onRules={() => setRules(true)} onTalk={(npcId, coming) => talk(village.id, npcId, coming)} onWater={setWater} onIndoors={inside => setIndoors(inside ? scene!.turn : null)} />}
    <Passage ref={passage} first={home && headingFor(home)} />
    {rules && catalog && snapshot && <><div className="world-dim" /><WorldRules catalog={catalog} onClose={() => setRules(false)} /></>}
    {error && <Trouble {...snapshot ? { onDismiss: dismissError } : { onRetry: () => void load() }}>{error}</Trouble>}
    {!scene && !error && <p className="sr-only" role="status">{tr('Loading…')}</p>}
  </div>
}
