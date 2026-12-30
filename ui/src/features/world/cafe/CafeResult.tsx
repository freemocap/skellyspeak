import { useI18n } from '../../../components/localization/i18n'
import type { CafeResultView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { Menu } from './CafeDoor'

/** What a shift came to: who was served, what it paid, and what is new on the menu. */
export function CafeResult({ result: { cafe, rush, served, atOnce, tips, coins, record, newly }, language, onName, onAgain, onLeave }: {
  result: CafeResultView
  language: LanguageInfo
  onName: (text: string) => void
  onAgain: (rush: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const notes = [
    !rush && atOnce > 0 ? tr('{count} right at once', { count: atOnce }) : null,
    tips > 0 ? tr('{count} tips', { count: tips }) : null,
    record ? tr('New record') : rush && cafe.bestRush !== null ? tr('Best {count}', { count: cafe.bestRush }) : null,
  ].filter(note => note !== null)
  return <div className="gym-board"><section className="world-frame gym-result cafe-result" aria-label={tr('Shift')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{tr('{count} guests served', { count: served })}</h2>
        {notes.length > 0 && <p className="world-note">{notes.join(' · ')}</p>}
      </div>
      <Coins amount={coins} signed />
    </div>
    {newly.length > 0 && <><h3 className="part-title">{tr('New on the menu')}</h3><Menu goods={newly} language={language} onName={onName} /></>}
    <footer>
      <button type="button" className="world-button primary" onClick={() => onAgain(rush)} autoFocus>{rush ? tr('Another rush') : tr('Another shift')}</button>
      {cafe.rushOpen && <button type="button" className="world-button" onClick={() => onAgain(!rush)}>{rush ? tr('Without a clock') : tr('Rush')}</button>}
      <button type="button" className="world-button" onClick={onLeave}>{tr('Leave')}</button>
    </footer>
  </section></div>
}
