import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { GymLineView, GymMedal, GymResultView } from '../../../generated/contracts'
import { medalOf } from '../art/gym'
import { Coins } from '../Counters'
import { PixelArt } from '../PixelArt'
import { ThrowOut } from './LineCard'
import { Replay } from './Replay'
import type { Room } from './room'
import { Score, SmallScore } from './Score'
import type { Lifted } from './useBar'

const CALLED: Record<GymMedal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

/** What a round came to: its score and its medal, what it paid, and every take of every line, which can be seen and heard once
 * more. */
export function GymResult({ result, lines, lifted, room, onAgain, onHall, onThrowOut }: {
  result: GymResultView
  lines: readonly GymLineView[]
  lifted: readonly Lifted[]
  room: Pick<Room, 'sounds' | 'loudness' | 'active' | 'language'>
  onAgain: () => void
  /** Back to where one chooses what to do. */
  onHall: () => void
  onThrowOut: (line: GymLineView) => void
}) {
  const tr = useI18n()
  const { language } = room, { score, medal, coins, record } = result
  const [open, setOpen] = useState<string | null>(null)
  const rests = (days: number) => days === 1 ? tr('Rested tomorrow') : tr('Rested in {count} days', { count: days })
  return <div className="gym-board"><section className="world-frame gym-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      {medal && <PixelArt art={medalOf(medal)} scale={3} />}
      <div>
        <h2 className="world-heading">{medal ? tr(CALLED[medal]) : tr('Round over')}</h2>
        {record && <p className="world-note">{tr('Best round so far')}</p>}
      </div>
      <Score score={score} best={null} />
      <Coins amount={coins} signed />
    </div>
    <ul>{result.lines.flatMap(({ itemId, restsDays, fromMemory }) => {
      const line = lines.find(entry => entry.itemId === itemId), takes = lifted.filter(entry => entry.itemId === itemId), seen = takes.find(entry => entry.recordingId === open)
      return line ? [<li key={itemId}>
        <span className="gym-result-line" lang={language.languageTag} dir={language.direction}>{line.text}</span>
        <small>
          {takes.length === 0 ? <SmallScore score={null} /> : takes.map((entry, nth) => <SmallScore key={entry.recordingId} score={entry.score} label={tr('Attempt {value0}', { value0: nth + 1 })} pressed={open === entry.recordingId} onPress={() => setOpen(open === entry.recordingId ? null : entry.recordingId)} />)}
          {fromMemory && <span className="gym-by-heart">{tr('By heart')}</span>}
          {restsDays > 0 && rests(restsDays)}
        </small>
        <ThrowOut onPress={() => onThrowOut(line)} />
        {seen && <Replay key={seen.recordingId} line={line} lifted={seen} room={room} />}
      </li>] : []
    })}</ul>
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} autoFocus>{tr('Another round')}</button>
      <button type="button" className="world-button" onClick={onHall}>{tr('Something else')}</button>
    </footer>
  </section></div>
}
