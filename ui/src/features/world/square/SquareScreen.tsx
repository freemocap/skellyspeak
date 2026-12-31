import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useStoredChoice } from '../../../components/persistence/useStoredChoice'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import { ReadingScopeContext } from '../../../components/reading/ReadingContext'
import type { Shown } from '../../../domain/conversation/answer-ways'
import { openOverlay } from '../../../domain/input/back'
import { seedFrom } from '../../../domain/world/noise'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { useLineHelpStore, useShownHelp } from '../../../state/settings/line-help'
import { useSettingsStore } from '../../../state/settings/settings'
import { usePresence } from '../going'
import { GymFrame, usePurse, useStage } from '../gym/GymFrame'
import { useChallenge } from '../lines/Difficulty'
import { useAbout } from '../lines/useAbout'
import { Bubble } from './Bubble'
import { canRead } from './calls'
import { Crowd } from './Crowd'
import type { Spot } from './scene'
import { bubbleAt, isWay, toward, type Tail } from './spots'
import { SquareDoor } from './SquareDoor'
import { SquarePanel } from './SquarePanel'
import { SquareResult } from './SquareResult'
import { createSquareStage } from './stage'
import { useSquare } from './useSquare'

const WORDS = ['shown', 'hidden'] as const
const nothing = () => {}
/** A press that has closed the card of a word came at most so long after that, in milliseconds. */
const CLOSES_MS = 80

/** On the square of a town. Villagers say whom they are looking for, and whoever has understood it finds that person in the crowd. */
export function SquareScreen({ village, catalog, snapshot, active, now, onClose }: {
  village: VillageView
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  active: boolean
  now: Date
  onClose: () => void
}) {
  const tr = useI18n()
  const screen = useRef<HTMLElement>(null), crowd = useRef<HTMLDivElement>(null)
  const settings = useSettingsStore(state => state.settings), policy = catalog.behavioralShaping.square
  const language = languageFor(village.languageId, village.varietyId)
  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)
  const letters = language.romanization !== null, shown = useShownHelp({ meanings: true, sounds: letters }), onShow = useLineHelpStore(state => state.show), help = { shown, onShow, letters }
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  const scope = useMemo(() => ({ language: village.languageId, variety: village.varietyId, explanation, explanationVariety }), [village.languageId, village.varietyId, explanation, explanationVariety])
  const [reads, onReads] = useStoredChoice<typeof WORDS[number]>('skellyspeak_square_words', WORDS), words = reads === 'shown'
  const [challenge, onChallenge] = useChallenge('square', village.languageId)

  const [spots, setSpots] = useState<readonly Spot[]>([]), [tail, setTail] = useState<Tail | null>(null), stand = useRef<readonly Spot[]>([])
  const plan = useRef({ look: village.look, seed: seedFrom(village.id) % 1000, night: darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6, town: village.npcs.map(({ look }) => look) })
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createSquareStage(paper, plan.current, {
    still, onSpots: all => { stand.current = all; setSpots(all) }, onBubble: mouth => setTail(mouth && bubbleAt(mouth, stand.current)),
  }), []), active)
  const [over, setOver] = useState(false)
  const { purse, flown, pay } = usePurse(screen, () => stage.current?.purse(), over)
  const present = usePresence(active)
  const square = useSquare({ village, active, present, stage, words, challenge, policy, explanation, explanationVariety, onPaid: pay })
  const { view, phase, round, scene, result, fault, pays, begin, choose, leave, press, again } = square, during = phase === 'round' && round !== null
  useEffect(() => { setOver(result !== null); if (result && result.atOnce * 2 >= result.calls && screen.current) playRewardSound({ kind: 'milestone' }, screen.current) }, [result])

  const out = useRef(() => {})
  out.current = () => { leave(); playEffect({ kind: 'door' }); onClose() }
  useEffect(() => openOverlay(() => out.current()), [])
  useEffect(() => { screen.current?.focus({ preventScroll: true }) }, [])

  /** Whom somebody points at, and whom the keys have reached. The keys are to be seen also while nobody can be pressed. */
  const [pointed, setPointed] = useState<{ person: number; keys: boolean } | null>(null), reached = useRef<Spot | null>(null)
  const points = during && pointed && (scene.open || pointed.keys) && spots.some(({ person }) => person === pointed.person) ? pointed.person : null
  useEffect(() => stage.current?.point(points), [points, stage])
  const going = useRef(during), key = useRef<(event: KeyboardEvent) => boolean>(() => false)
  going.current = during
  key.current = event => {
    if (!during) return false
    if (event.code === 'Space') { again(); return true }
    if (!isWay(event.key)) return false
    const on = document.activeElement?.closest<HTMLElement>('.square-person'), from = spots.find(({ person }) => String(person) === on?.dataset.person) ?? reached.current, to = toward(spots, from, event.key)
    if (to) crowd.current?.querySelector<HTMLElement>(`[data-person="${to.person}"]`)?.focus()
    return true
  }
  useEffect(() => {
    if (!active) return
    const down = (event: KeyboardEvent) => {
      const on = event.target as Element | null
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || on?.closest?.('select, dialog')) return
      // The card of a word goes first, and nobody drops a round by a key that was meant for that.
      if (event.key === 'Escape') { if (!going.current && present.here() && !document.querySelector('.saved-word-help')) out.current(); return }
      // Somebody in the crowd is pressed with Enter. The space bar is for whoever speaks.
      if (!on?.closest?.('button:not(.square-person), input, textarea, [role="button"], [role="slider"]') && key.current(event)) event.preventDefault()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [active, present])

  const { varietyId } = village
  const heard = useMemo(() => round && result ? round.calls.slice(0, scene.found.length + (scene.open ? 1 : 0)).map((call, nth) => ({ ...call, misses: scene.found[nth] ?? scene.misses })) : [], [round, result, scene])
  /** What it means would tell all of it at once. So as long as somebody is looked for it is only there for whoever asks for it, each
   * time anew, and after that as everywhere. */
  const [asked, setAsked] = useState<string | null>(null), line = round && scene.call && `${round.id} ${scene.call.nth}`, means = line !== null && asked === line || !scene.open && shown.meanings
  const helps = { letters, shown: { ...shown, meanings: means }, onShow: ({ meanings, ...others }: Partial<Shown>) => {
    if (meanings === undefined) onShow(others)
    else { setAsked(meanings && scene.open ? line : null); if (!scene.open) onShow({ meanings }) }
  } }
  // It is asked for while they are still looking, so that it is there as soon as somebody was found.
  const inSight = phase === 'over' ? heard : during && scene.call ? [scene.call] : [], about = useAbout(inSight.map(({ text }) => ({ text, varietyId })), scope, { meanings: shown.meanings || means, sounds: letters && shown.sounds })
  const closed = useRef(-Infinity), { reads: onLook } = present, lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: open => { if (!open) closed.current = performance.now(); onLook(open) } }), [onLook])
  /** Whoever has the card of a word before them and presses beside it only wants to close that. */
  const aim = useCallback(() => present.here() && performance.now() - closed.current > CLOSES_MS, [present])

  return <section ref={screen} className="gym square" role="dialog" aria-modal="true" aria-label={tr('Square')} tabIndex={-1} data-phase={phase}>
    <ReadingScopeContext value={scope}><LookingUpContext value={during ? lookingUp : null}><GymFrame title={tr('Square')} leaves={tr('Leave the square')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={square.trouble} onLeave={() => out.current()}
      notice={phase === 'getting' ? tr('People are coming…') : null}
      progress={during ? <Progress found={scene.found} all={round.calls.length} open={scene.open} /> : undefined}
      board={<>
        {during && <Crowd ref={crowd} spots={spots} open={scene.open} onAim={aim} onPress={press} onPoint={setPointed} onReach={spot => { reached.current = spot }} />}
        {during && tail && pays && <Bubble tail={tail} pays={pays} speaking={scene.open && scene.speaking} waits={!scene.open} onAgain={again} />}
        {during && scene.row > 1 && !scene.open && <output key={scene.row} className="garden-row">{tr('{count} in a row', { count: scene.row })}</output>}
        {phase === 'door' && <SquareDoor view={view} challenge={{ value: challenge, onChange: onChallenge }} onBegin={() => void begin()} />}
        {phase === 'over' && result && round && <SquareResult result={result} round={round} calls={heard} about={about.of} language={language} help={help} voice={({ text, who }) => square.voiceOf({ text, varietyId, who })} fault={fault} onAgain={() => void begin()} onChoose={choose} />}
      </>}>
      {during && <SquarePanel call={scene.call} reads={canRead(scene, words)} calls={round.calls} about={about.of} language={language} varietyId={varietyId} help={helps} speaking={scene.speaking} words={words} fault={fault} onWords={() => onReads(words ? 'hidden' : 'shown')} onPeek={square.peek} onAgain={again} />}
    </GymFrame></LookingUpContext></ReadingScopeContext>
  </section>
}

/** Everybody who is looked for in a round as a small mark: found with the first press, or later. */
function Progress({ found, all, open }: { found: readonly number[]; all: number; open: boolean }) {
  const tr = useI18n()
  return <span className="gym-lifted" role="img" aria-label={tr('{done} of {all} found', { done: found.length, all })}>
    {Array.from({ length: all }, (_, nth) => <i key={nth} data-band={nth < found.length ? found[nth] === 0 ? 'well' : 'fair' : undefined} data-now={open && nth === found.length ? '' : undefined} />)}
  </span>
}
