import { useState, type ReactNode } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { GymBoutResultView, GymLineView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { Coins } from '../Counters'
import { focused } from '../focused'
import { LineList } from '../lines/LineList'
import { useAbout } from '../lines/useAbout'
import { useFew } from '../lines/useFew'
import type { Thrown } from './bout'
import { inOneGo } from './pictures'
import { Replay } from './Replay'
import type { Room } from './room'
import { Score, SmallScore, TakeKey } from './Score'
import { useSay } from '../lines/useSay'
import { joined } from './wav'

/** What a bout came to: how much of it landed, how fast that was at the speed bag, and how each line went. */
export function BoutResult({ result: { station, score, wordsPerMinute, coins, record, items: scores }, items, thrown = [], room, onAgain, onHall, children }: {
  result: GymBoutResultView
  items: readonly GymLineView[]
  /** The combinations of the bag, each of which can be seen and heard once more. */
  thrown?: readonly Thrown[]
  room: Pick<Room, 'sounds' | 'loudness' | 'active' | 'language' | 'help' | 'scope'>
  onAgain: () => void
  /** Back to where one chooses what to do. */
  onHall: () => void
  /** What else there is to see of it. */
  children?: ReactNode
}) {
  const tr = useI18n()
  const { language, sounds, loudness, help, scope } = room
  const landed = thrown.filter(({ landed, take }) => landed && take)
  const [open, setOpen] = useState<number | null>(null)
  const [mute, setMute] = useState<unknown>(null)
  const seen = landed.find(({ combo }) => combo.nth === open)
  // The ones that went worst come first: those are worth another look.
  const said = scores.filter(({ thrown: times }) => times > 0).sort((one, other) => one.score - other.score).flatMap(came => { const line = items.find(({ itemId }) => itemId === came.itemId); return line ? [{ ...line, score: came.score }] : [] })
  const few = useFew(said)
  /** Of the combinations as well it is those that went worst, until somebody wants to see all of it. */
  const keys = few.onMore ? [...landed].sort((one, other) => one.landed!.score - other.landed!.score).slice(0, FEW) : landed
  const voice = useSay({ sounds, loudness, onError: setMute }), about = useAbout(children ? NOTHING : few.lines, scope, { meanings: help.shown.meanings, sounds: help.letters && help.shown.sounds })
  return <div className="gym-board"><section className="world-frame gym-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{station === 'speed_bag' && wordsPerMinute !== null ? tr('{count} a minute', { count: wordsPerMinute }) : tr('Round over')}</h2>
        {record && <p className="world-note">{tr('New record')}</p>}
      </div>
      <Score score={score} best={null} />
      <Coins amount={coins} signed />
    </div>
    {children ?? <>
      <div className="gym-ahead one-row"><strong>{tr('Lines')}</strong><HelpSwitches {...help} /></div>
      <LineList label={tr('Lines')} {...few} about={about.of} shown={help.shown} language={language} voice={voice.of}>{line => <SmallScore score={line.score} />}</LineList>
    </>}
    {mute != null && <ErrorNotice as="p" error={mute}>{errorMessage(mute)}</ErrorNotice>}
    {landed.length > 0 && <ol className="gym-combos" aria-label={tr('Combinations')}>{keys.map(({ combo, punches, landed: came }) => <li key={combo.nth}>
      <TakeKey score={came!.score} label={tr('See it once more')} open={open === combo.nth} onPress={() => setOpen(open === combo.nth ? null : combo.nth)}><span className="gym-numbers">{punches.map((punch, place) => <b key={place} className="punch-number">{tr.number(punch + 1)}</b>)}</span></TakeKey>
    </li>)}</ol>}
    {seen && <Replay key={seen.combo.nth} line={seen.combo} recordingId={seen.take!.recordingId} outcomes={seen.landed!.hits.flatMap(({ words }) => words)} room={room} take={() => sounds.takeOf(seen.combo.itemId, seen.take!.recordingId)}
      target={async () => { const all = await Promise.all(seen.order.map(item => sounds.targetOf(items[item]))); return { audio: { audioBase64: joined(all.map(({ audio }) => audio.audioBase64)), alignment: null }, seen: inOneGo(all.map(part => part.seen)) } }} />}
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} ref={focused}>{tr('Another round')}</button>
      <button type="button" className="world-button" onClick={onHall}>{tr('Something else')}</button>
    </footer>
  </section></div>
}
const NOTHING: readonly GymLineView[] = []
/** So many combinations there are at first. */
const FEW = 2
