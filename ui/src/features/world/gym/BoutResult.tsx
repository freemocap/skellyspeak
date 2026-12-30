import { useI18n } from '../../../components/localization/i18n'
import type { GymBoutResultView, GymLineView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'
import { Score, SmallScore } from './Score'

/** What a bout came to: how much of it landed, how fast that was at the speed bag, and how each line went. */
export function BoutResult({ result: { station, score, wordsPerMinute, coins, record, items: scores }, items, language, speaking, onSay, onAgain, onHall }: {
  result: GymBoutResultView
  items: readonly GymLineView[]
  language: LanguageInfo
  /** The card of the line that is heard now. */
  speaking: string | null
  onSay: (line: GymLineView) => void
  onAgain: () => void
  /** Back to where one chooses what to do. */
  onHall: () => void
}) {
  const tr = useI18n()
  return <div className="gym-board"><section className="world-frame gym-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{station === 'speed_bag' && wordsPerMinute !== null ? tr('{count} a minute', { count: wordsPerMinute }) : tr('Round over')}</h2>
        {record && <p className="world-note">{tr('New record')}</p>}
      </div>
      <Score score={score} best={null} />
      <Coins amount={coins} signed />
    </div>
    <ul className="gym-bout-lines">{scores.flatMap(({ itemId, score: came, thrown }, nth) => {
      const line = items.find(entry => entry.itemId === itemId)
      return line ? [<li key={`${itemId}-${nth}`}><button type="button" className="gym-bout-line" title={tr('Hear it')} data-speaking={speaking === itemId ? '' : undefined} onClick={() => onSay(line)}><Glyph name="voice" /><span lang={language.languageTag} dir={language.direction}>{line.text}</span></button><SmallScore score={thrown > 0 ? came : null} /></li>] : []
    })}</ul>
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} autoFocus>{tr('Another round')}</button>
      <button type="button" className="world-button" onClick={onHall}>{tr('Something else')}</button>
    </footer>
  </section></div>
}
