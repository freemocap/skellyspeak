import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { usePresence } from '../going'
import { gloveOf } from '../art/boxing'
import { glyph } from '../art/glyphs'
import { Difficulty } from '../lines/Difficulty'
import { LineRow } from '../lines/Line'
import { useAbout } from '../lines/useAbout'
import { peopleOf } from './BarRoom'
import { Belt, WORDS, type Belted } from './Belt'
import { BoutResult } from './BoutResult'
import { TIMES, type Time } from './choices'
import { FirstUp, KindChoice } from './Corner'
import { Choice } from './GymChoices'
import { GymFrame, usePurse, useStage } from './GymFrame'
import { GymHall } from './GymHall'
import { GymRecorder } from './GymRecorder'
import { Replay } from './Replay'
import { createRingStage } from './ring'
import type { Room } from './room'
import { useBout, usePicks } from './useBout'
import { useSay } from '../lines/useSay'
import { useSpeed } from './useSpeed'

const nothing = () => {}
const NOBODY: readonly { text: string; varietyId: string }[] = []
/** So many of the words are there to see before it begins. */
const FIRST = 6

/** At the speed bag. Words come one at a time, and the next one is there as soon as the one before has been said. Each of them
 * joins a belt of pictures: the voice to come near to, and one's own under it. */
export function SpeedRoom({ room }: { room: Room }) {
  const tr = useI18n()
  const { village, snapshot, active, language, help, scope, choices, challenge, policy, view, onView, sounds, loudness, onLeave, host } = room
  const { explanation, explanationVariety } = scope
  const people = useRef(peopleOf(snapshot, village.languageId))
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createRingStage(paper, 'speed_bag', people.current, { still, loud: microphoneLevel }), []), active)
  const play = useBout({ village, station: 'speed_bag', kind: choices.kind, challenge: challenge.value, onView, explanation, explanationVariety })
  const { phase, bout: open, result, trouble, insist } = play
  const { purse, flown, pay } = usePurse(host, () => stage.current?.bag(), result !== null)
  const deck = usePicks({ village, station: 'speed_bag', kind: choices.kind, challenge: challenge.value, many: choices.words, explanation, explanationVariety })
  const picks = useMemo(() => deck.picks ? deck.picked.map(pick => deck.picks![pick]) : [], [deck.picks, deck.picked])
  const present = usePresence(active)
  const speed = useSpeed({ stage, present, sounds, time: choices.time, insist, onPaid: pay })
  const { count, at, hits, fault, setFault, flow, press, held, rests, box } = speed, { mic } = flow
  const voice = useSay({ sounds, loudness, onError: setFault }), { stop: hush } = voice
  /** What came with the language says what it means, also once it is a word of a bout. */
  const lines = useMemo(() => open?.items.map(line => { const pick = picks.find(({ text }) => text === line.text); return { ...line, label: pick?.label ?? null, meaning: line.meaning ?? pick?.meaning ?? null, romanized: pick?.romanized ?? null } }), [open, picks])
  const about = useAbout(lines ?? NOBODY, scope, { meanings: help.shown.meanings, sounds: help.letters && help.shown.sounds })
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: present.reads }), [present])
  useEffect(() => { if (result) { stage.current?.cheer(result.record ? 'record' : result.score >= 90 ? 'gold' : result.score >= 70 ? 'silver' : result.score >= 40 ? 'bronze' : 'none'); if (result.score >= 40 && host.current) playRewardSound({ kind: 'milestone' }, host.current) } }, [result, stage, host])
  useEffect(() => { if (!active) hush() }, [active, hush])

  const { onSpace } = room
  useEffect(() => onSpace(press), [onSpace, press])
  const out = () => { play.leave(); onLeave() }
  useEffect(() => room.onOut(out))
  /** The word that is looked at more closely afterwards. */
  const [looked, setLooked] = useState<number | null>(null)
  useEffect(() => setLooked(null), [open?.id])

  const during = phase === 'fighting' && open !== null, items = lines ?? []
  const now = during && count === null && at !== null ? items[at] : null
  const belted = items.map((line, place): Belted => { const { target, own, score, outcomes, over } = hits[place] ?? { target: null, own: null, score: null, outcomes: [], over: false }; return { line, target, own, score, outcomes, over } })
  const again = () => { hush(); void play.begin(picks, box) }
  const line = looked === null ? null : items[looked], own = looked === null ? null : hits[looked]?.own
  return <GymFrame title={tr('Speed bag')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={out}
    notice={phase === 'getting' ? tr('Getting your lines…') : phase === 'paying' ? tr('Counting…') : null}
    progress={during ? <span className="gym-count">{tr.number(Math.min(items.length, (at ?? 0) + 1))}/{tr.number(items.length)}</span> : undefined}
    board={phase === 'door' ? <GymHall {...room.hall} title={tr('Say each word at once')} played={view && view.bouts} ready={picks.length > 3} beginning={tr('Begin')} onBegin={again}
      steps={[{ art: glyph('list'), text: tr('A word comes up') }, { art: glyph('said'), text: tr('Say it at once') }, { art: gloveOf(2), text: tr('The next one comes') }]}>
        <div className="gym-choices">
          <Difficulty {...challenge} follows={view?.follows.speedBag ?? null} />
          <KindChoice choices={choices} />
          <Choice label={tr('How many')} value={String(choices.words)} onChange={choices.onWords} options={policy.speed_bag.words_to_choose.map(many => [String(many), tr.number(many)] as const)} />
          <Choice<Time> label={tr('Time for each')} value={choices.time} onChange={choices.onTime} options={TIMES.map(time => [time, time === 'none' ? tr('No limit') : tr.number(Number(time), { style: 'unit', unit: 'second', unitDisplay: 'narrow' })] as const)} />
        </div>
        <strong className="gym-ahead">{tr('First up')}</strong>
        <FirstUp deck={deck} many={FIRST} close language={language} about={about.of} shown={WORDS} voice={voice.of} />
      </GymHall>
      : phase === 'over' && result && open ? <BoutResult result={result} items={items} room={room} onAgain={again} onHall={play.toHall}>
        <Belt words={belted} language={language} about={about.of} voice={voice.of} open={looked} onOpen={place => setLooked(looked === place ? null : place)} />
        {line && own && <Replay key={own.recordingId} line={line} recordingId={own.recordingId} outcomes={hits[looked!].outcomes} target={() => hits[looked!].score === null ? sounds.lookOf(line, open.itemId) : sounds.targetOf(line)} take={() => sounds.takeOf(open.itemId, own.recordingId)} name={line.who?.romanizedName ?? line.who?.name} room={room} />}
      </BoutResult>
      : during && count !== null ? <strong key={count} className="speed-count" role="status">{tr.number(count)}</strong>
      : during && rests ? <div className="garden-paused"><p className="world-chip" role="status">{tr('Go on when you like')}</p><button type="button" className="world-button primary" onClick={press} autoFocus>{tr('Go on')}</button></div> : undefined}>
    {during && <Resizable id="gym-speed" label={tr('Resize panel')} min={280} className="gym-panel ring-panel world-frame">
      <LookingUpContext value={lookingUp}>
        <div className="speed-now" dir={language.direction} aria-live="assertive">
          {now ? <LineRow key={at} line={now} about={about.of(now)} shown={help.shown} language={language} voice={null} /> : <small role="status">{tr(count !== null ? 'Say each word at once' : 'Counting…')}</small>}
        </div>
        {/* How much time there is left for it. It begins anew for whoever has been away. */}
        {now && choices.time !== 'none' && <i key={`${open.id} ${at} ${held}`} className="speed-limit" data-held={held ? '' : undefined} style={{ animationDuration: `${choices.time}s` }} aria-hidden="true" />}
        <Belt words={belted.slice(0, at ?? 0)} language={language} about={about.of} />
      </LookingUpContext>
      {(fault ?? (mic.recording ? null : mic.failure)) != null && <ErrorNotice as="p" error={fault ?? mic.failure}>{errorMessage(fault ?? mic.failure)}</ErrorNotice>}
      <GymRecorder takes={{ mic, press }} mode="tap" onMode={() => {}} turn={false} onGoOn={press} keys={<HelpSwitches {...help} />} />
    </Resizable>}
  </GymFrame>
}
