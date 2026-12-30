import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { useClipPreview } from '../../../components/media/useClipPreview'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import type { GymLineView } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { gloveOf } from '../art/boxing'
import { glyph } from '../art/glyphs'
import { gone, lastOf, usePresence } from '../going'
import { Difficulty } from '../lines/Difficulty'
import { LineRow } from '../lines/Line'
import { useAbout } from '../lines/useAbout'
import { PixelArt } from '../PixelArt'
import { peopleOf } from './BarRoom'
import type { Bagged, Thrown } from './bout'
import { BoutResult } from './BoutResult'
import { BagChoices, FirstUp, PUNCHES } from './Corner'
import { DuringChoices, SpeedChoice } from './GymChoices'
import { GymFrame, usePurse, useStage } from './GymFrame'
import { GymHall } from './GymHall'
import { GymRecorder } from './GymRecorder'
import { linesFor } from './hands'
import { Match } from './Match'
import { inOneGo } from './pictures'
import { createRingStage, type Punch } from './ring'
import type { Room } from './room'
import { bandOf, Score } from './Score'
import { useBag } from './useBag'
import { useBout, usePicks } from './useBout'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'
import { useSay } from '../lines/useSay'
import type { Sounded } from '../lines/useSounds'
import { useTakes } from './useTakes'
import { joined } from './wav'

const SIX = PUNCHES.length
const [NONE, ALL] = [() => false, () => true]
const nothing = () => {}
/** From here on a combination was a clean one, and several of them in a row are a streak. */
const CLEAN = 90

/** At the bag. Six lines are on the six punches, and after two combinations there are others, out of everything that this language
 * has here. Numbers are called out, whoever boxes says what is on them, and the next numbers come right after that. What came of
 * the last ones stands there meanwhile. */
export function BagRoom({ room }: { room: Room }) {
  const tr = useI18n()
  const { village, snapshot, active, language, help, scope, choices, challenge, policy, view, onView, sounds, loudness, onLeave, host } = room
  const { explanation, explanationVariety } = scope, changes = choices.hands === 'change'
  const people = useRef(peopleOf(snapshot, village.languageId))
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createRingStage(paper, 'bag', people.current, { still, loud: microphoneLevel }), []), active)
  const present = usePresence(active), takes = useTakes(choices.mode, present), { mic } = takes
  const play = useBout({ village, station: 'bag', kind: choices.kind, challenge: challenge.value, combos: choices.combos, onView, explanation, explanationVariety })
  const { phase, bout: open, result, trouble, insist } = play
  const { purse, flown, pay } = usePurse(host, () => stage.current?.bag(), result !== null)
  const deck = usePicks({ village, station: 'bag', kind: choices.kind, challenge: challenge.value, many: changes ? linesFor(SIX, choices.combos) : SIX, explanation, explanationVariety })
  const picks = useMemo(() => deck.picks ? deck.picked.map(pick => deck.picks![pick]) : [], [deck.picks, deck.picked])
  /** Whoever calls the numbers out. */
  const caller = useRef<AbortController | null>(null)
  const bag = useBag({ stage, present, takes, sounds, choices, trained: policy.bag.calls, loudness, scope, insist, onPaid: pay, onVoice: useCallback((voice: AbortController | null) => { caller.current = voice }, []) })
  const { scene, thrown, fault, setFault, rests, wake, run } = bag
  const voice = useSay({ sounds, loudness, onError: setFault }), { stop: hush } = voice
  /** What came with the language says what it means, also once it is a line of a bout. */
  const named = useCallback((line: GymLineView) => { const pick = picks.find(({ text }) => text === line.text); return { ...line, label: pick?.label ?? null, meaning: line.meaning ?? pick?.meaning ?? null, romanized: pick?.romanized ?? null } }, [picks])
  const about = useAbout(phase === 'door' ? picks.slice(0, SIX) : scene ? scene.hand.map(item => named(open!.items[item])) : NOBODY, scope, { meanings: help.shown.meanings, sounds: help.letters && help.shown.sounds })
  useEffect(() => { if (result) { stage.current?.cheer(result.record ? 'record' : result.score >= 90 ? 'gold' : result.score >= 70 ? 'silver' : result.score >= 40 ? 'bronze' : 'none'); if (result.score >= 40 && host.current) playRewardSound({ kind: 'milestone' }, host.current) } }, [result, stage, host])
  useEffect(() => { if (!active) { hush(); caller.current?.abort(gone()) } }, [active, hush])
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: present.reads }), [present])

  const learner = scene?.turn === 'learner' && !rests
  useEffect(() => stage.current?.speak(learner && mic.recording), [learner, mic.recording, stage])
  /** While they speak it is what they say that stands there. What came of the last one stands there while the next one is called out. */
  const last = lastOf(thrown, ({ take, over }) => take !== null || !over), now = scene?.combo ? { ...scene, combo: scene.combo, take: null, landed: null } : null, pair = learner && now ? now : last ?? now
  const target = useLoaded<Sounded>(open && pair ? pair.order.join(' ') : null, async () => {
    const all = await Promise.all(pair!.order.map(item => sounds.targetOf(open!.items[item])))
    return { audio: { audioBase64: joined(all.map(({ audio }) => audio.audioBase64)), alignment: null }, seen: inOneGo(all.map(({ seen }) => seen)) }
  })
  const take = useLoaded(pair?.take && pair.landed ? `${pair.combo.itemId}/${pair.take.recordingId}` : null, () => sounds.takeOf(pair!.combo.itemId, pair!.take!.recordingId))
  const clip = useClipPreview(open?.itemId ?? null, mic.listeningStatus)
  /** Its picture is there before anybody has understood it, and stays until the one that was kept has come. */
  const unheard = last !== undefined && pair === last && last.over && last.landed === null, fresh = !unheard && last && pair === last && (!last.take || last.take.recordingId === clip.preview?.recordingId) ? clip.preview : null
  const quiet = !mic.recording && !mic.starting && active && scene?.turn !== 'calls'
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: quiet, onError: setFault })
  /** Lines that somebody has looked up in this combination. That costs nothing here. */
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => setOpened(new Set()), [scene?.nth])

  const goOn = useCallback(() => { if (rests) wake(); else caller.current?.abort(gone()) }, [rests, wake])
  const { onSpace } = room
  useEffect(() => onSpace(() => { if (!learner) goOn(); else if (choices.mode !== 'hold') takes.press() }), [onSpace, learner, choices.mode, takes, goOn])
  const out = () => { play.leave(); onLeave() }
  useEffect(() => room.onOut(out))

  const during = phase === 'fighting' && open !== null && scene !== null
  const latestHit = (item: number) => lastOf(thrown, ({ landed }) => Boolean(landed?.hits.some(hit => hit.item === item)))?.landed?.hits.find(hit => hit.item === item)
  const task = !during ? null : rests ? tr('Go on when you like') : scene.turn === 'deals' ? tr('New lines') : scene.turn === 'calls' ? tr('Listen to the numbers') : tr('Say those lines, in order')
  const again = () => { hush(); void play.begin(picks, run) }
  const trouble2 = fault ?? (mic.failure !== null && !mic.recording ? mic.failure : null) ?? clip.failure ?? take.failure

  return <GymFrame title={tr('Punching bag')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={out} task={task}
    notice={phase === 'getting' ? tr('Getting your lines…') : phase === 'paying' ? tr('Counting…') : null}
    progress={during ? <Progress thrown={thrown} now={scene.nth} all={open.calls.length} /> : undefined}
    board={phase === 'door' ? <GymHall {...room.hall} title={tr('Six lines, six punches')} played={view && view.bouts} ready={picks.length > 1} beginning={tr('Begin')} onBegin={again}
      steps={[{ art: gloveOf(1), text: tr('Each number is a line') }, { art: glyph('voice'), text: tr('Hear the numbers') }, { art: gloveOf(3), text: tr('Say those lines, in order') }]}>
        <div className="gym-choices"><Difficulty {...challenge} follows={view?.follows.bag ?? null} /><BagChoices choices={choices} policy={policy} languageId={village.languageId} /></div>
        <div className="gym-ahead one-row"><strong>{tr('First up')}</strong><HelpSwitches {...help} /></div>
        <FirstUp deck={deck} many={SIX} close={changes} language={language} about={about.of} shown={help.shown} voice={voice.of} changes={!changes} />
        {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
      </GymHall>
      : phase === 'over' && result && open ? <BoutResult result={result} items={open.items.map(named)} thrown={thrown} room={room} onAgain={again} onHall={play.toHall} />
      : during ? <><Called scene={scene} /><Stamp thrown={thrown} /></> : undefined}>
    {during && <Resizable id="gym-ring" label={tr('Resize panel')} min={260} className="gym-panel ring-panel world-frame">
      <LookingUpContext value={lookingUp}>
        <div className="ring-lines">
          <ol className="ring-cards" data-turn={scene.turn}>{scene.hand.map((item, place) => {
            const line = open.items[item], { punches } = scene, hit = latestHit(item), hidden = choices.face === 'numbers' && !opened.has(item)
            // Nobody has time to read what all six of them mean, and whoever has said one well needs no more help with it.
            const helps = rests || punches.includes(place) && !(hit && bandOf(hit.score) === 'well')
            return <li key={`${place} ${line.itemId}`} className="ring-card" title={tr(PUNCHES[place])} data-helps={helps ? '' : undefined} data-called={punches.slice(0, scene.called).includes(place) ? '' : undefined} data-said={punches.slice(0, scene.said).includes(place) ? '' : undefined} data-band={hit && !learner ? bandOf(hit.score) : undefined}>
              <span className="ring-number"><b className="punch-number">{tr.number(place + 1)}</b><PixelArt art={gloveOf((place + 1) as Punch)} /></span>
              <LineRow line={line} about={hidden ? undefined : about.of(named(line))} shown={help.shown} language={language} voice={null} covered={hidden ? ALL : undefined} onUncover={() => setOpened(known => new Set([...known, item]))} uncovers={tr('Show it')} />
            </li>
          })}</ol>
          {pair?.landed && <Score key={pair.combo.nth} score={pair.landed.score} best={null} />}
        </div>
      </LookingUpContext>
      {pair && <Match line={pair.combo} target={target.value?.seen ?? null} targetNote={<p role="status">{target.waiting ? tr('Loading…') : target.failure ? errorMessage(target.failure) : ''}</p>} take={take.value?.seen ?? null} recordingId={pair.take?.recordingId} clip={take.value ? null : fresh}
        outcomes={pair.landed?.hits.flatMap(({ words }) => words) ?? []} covered={choices.face === 'numbers' && !pair.landed ? ALL : NONE} direction={language.direction} duet={duet} enabled={quiet && voice.speaking === null} names={{ target: tr('Voice'), take: tr('You') }}
        hint={<p>{unheard ? tr('Not heard. It comes again.') : learner ? tr('Your voice comes here') : ''}</p>} />}
      {trouble2 != null && <ErrorNotice as="p" error={trouble2}>{errorMessage(trouble2)}</ErrorNotice>}
      <GymRecorder takes={takes} mode={choices.mode} onMode={choices.onMode} turn={learner} settings={<DuringChoices choices={choices} languageId={village.languageId} />} onGoOn={goOn} keys={<>
        <HelpSwitches {...help} />
        <SpeedChoice languageId={village.languageId} />
        {rests && <button type="button" className="world-button primary gym-next" onClick={wake}>{tr('Go on')}</button>}
      </>} />
    </Resizable>}
  </GymFrame>
}
const NOBODY: readonly { text: string; varietyId: string }[] = []

/** The numbers that are called out, large, and which of them have been said. */
function Called({ scene: { punches, called, said, nth, turn } }: { scene: Bagged }) {
  const tr = useI18n()
  if (turn === 'deals') return null
  return <ol key={nth} className="ring-call" aria-label={tr('Combination')}>{punches.map((punch, place) =>
    <li key={place} data-called={place < called ? '' : undefined} data-said={place < said ? '' : undefined}><PixelArt art={gloveOf((punch + 1) as Punch)} /><strong>{tr.number(punch + 1)}</strong></li>)}</ol>
}

/** What came of the combination before, for a moment over the bag, and how many clean ones there were in a row. */
function Stamp({ thrown }: { thrown: readonly Thrown[] }) {
  const tr = useI18n()
  const known = thrown.filter(({ landed }) => landed !== null), last = known.at(-1)
  if (!last?.landed) return null
  const broken = [...known].reverse().findIndex(({ landed }) => (landed?.score ?? 0) < CLEAN), streak = broken < 0 ? known.length : broken
  return <output key={last.combo.nth} className="ring-stamp" data-band={bandOf(last.landed.score)}><strong>{tr.number(last.landed.score / 100, { style: 'percent' })}</strong>{streak > 1 && <small>{tr('{count} in a row', { count: streak })}</small>}</output>
}

/** Every combination of the bout as a small lamp, as bright as it landed. */
function Progress({ thrown, now, all }: { thrown: readonly Thrown[]; now: number; all: number }) {
  const tr = useI18n()
  const came = Array.from({ length: all }, (_, nth) => lastOf(thrown, one => one.nth === nth)), done = came.filter(one => one?.over).length
  return <span className="gym-lifted" role="img" aria-label={tr('{done} of {all} combinations', { done, all })}>
    {came.map((one, nth) => <i key={nth} data-band={one?.landed ? bandOf(one.landed.score) : undefined} data-left-out={one?.over && !one.landed ? '' : undefined} data-now={nth === now ? '' : undefined} />)}
  </span>
}
