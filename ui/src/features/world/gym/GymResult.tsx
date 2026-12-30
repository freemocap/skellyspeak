import { useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { GymLineView, GymMedal, GymResultView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { medalOf } from '../art/gym'
import { Coins } from '../Counters'
import { focused } from '../focused'
import { LineBlock } from '../lines/Line'
import type { AboutOf } from '../lines/useAbout'
import { Glyph, PixelArt } from '../PixelArt'
import { ThrowOut } from './LineCard'
import { Replay } from './Replay'
import type { Room } from './room'
import { Score, SmallScore, TakeKey } from './Score'
import type { Lifted } from './useBar'
import { useSay } from '../lines/useSay'

const CALLED: Record<GymMedal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

/** What a round came to: its score and its medal, what it paid, and every take of every line, which can be seen and heard once
 * more. */
export function GymResult({ result, lines, about, lifted, room, onAgain, onHall, onThrowOut }: {
  result: GymResultView
  lines: readonly GymLineView[]
  about: AboutOf
  lifted: readonly Lifted[]
  room: Pick<Room, 'sounds' | 'loudness' | 'active' | 'language' | 'help'>
  onAgain: () => void
  /** Back to where one chooses what to do. */
  onHall: () => void
  onThrowOut: (line: GymLineView) => void
}) {
  const tr = useI18n()
  const { language, sounds, loudness, help } = room, { score, medal, coins, record, purse } = result
  const [open, setOpen] = useState<string | null>(null)
  const [mute, setMute] = useState<unknown>(null)
  const voice = useSay({ sounds, loudness, onError: setMute })
  return <div className="gym-board"><section className="world-frame gym-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      {medal && <PixelArt art={medalOf(medal)} scale={3} />}
      <div>
        <h2 className="world-heading">{medal ? tr(CALLED[medal]) : tr('Round over')}</h2>
        {record && <p className="world-note">{tr('Best round so far')}</p>}
      </div>
      <Score score={score} best={null} />
      <span className="gym-paid"><Coins amount={coins} signed />{purse > 0 && <small title={tr('What was left in your purse')}><Glyph name="purse" />{tr.number(purse)}</small>}</span>
    </div>
    <div className="gym-ahead one-row"><strong>{tr('Lines')}</strong><HelpSwitches {...help} /></div>
    <ul>{result.lines.flatMap(({ itemId, fromMemory }) => {
      const line = lines.find(entry => entry.itemId === itemId), takes = lifted.filter(entry => entry.itemId === itemId), seen = takes.find(entry => entry.recordingId === open)
      return line ? [<li key={itemId}>
        <LineBlock line={line} about={about(line)} shown={help.shown} language={language} voice={voice.of(line)} outcomes={seen?.words}><ThrowOut onPress={() => onThrowOut(line)} /></LineBlock>
        <small>
          {takes.length === 0 ? <SmallScore score={null} /> : takes.map((entry, nth) => <TakeKey key={entry.recordingId} score={entry.score} label={tr('Attempt {value0}', { value0: nth + 1 })} open={open === entry.recordingId} onPress={() => setOpen(open === entry.recordingId ? null : entry.recordingId)} />)}
          {fromMemory && <span className="gym-by-heart">{tr('By heart')}</span>}
        </small>
        {seen && <Replay key={seen.recordingId} line={line} recordingId={seen.recordingId} outcomes={seen.words} target={() => room.sounds.targetOf(line)} take={() => room.sounds.takeOf(itemId, seen.recordingId)} name={line.who?.romanizedName ?? line.who?.name} room={room} />}
      </li>] : []
    })}</ul>
    {mute != null && <ErrorNotice as="p" error={mute}>{errorMessage(mute)}</ErrorNotice>}
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} ref={focused}>{tr('Another round')}</button>
      <button type="button" className="world-button" onClick={onHall}>{tr('Something else')}</button>
    </footer>
  </section></div>
}
