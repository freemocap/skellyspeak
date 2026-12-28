import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { useI18n } from '../../../components/localization/i18n'
import type { PacingNumbers, PacingSpeed } from '../../../generated/contracts'

/** The whole rule, and how fast it goes. */
export function PaceRule({ numbers: { speed, goodTalks, hardTalks, freeLookupPercent }, busy, onSpeed }: {
  numbers: PacingNumbers
  busy: boolean
  onSpeed: (speed: PacingSpeed) => void
}) {
  const tr = useI18n()
  return <>
    <div className="pace-speed"><span>{tr('Speed')}</span>
      <SegmentedChoice label={tr('Speed')} value={speed} disabled={busy} options={[['slow', tr('Slow')], ['normal', tr('Normal')], ['fast', tr('Fast')]]} onChange={onSpeed} /></div>
    <ul className="pace-rule">
      <li data-way="up"><span className="pace-arrow" aria-hidden="true">▲</span><span><strong>{tr('Level up')}</strong> {tr('{count} good talks in a row', { count: goodTalks })}</span>
        <small>{tr('Good: nothing goes wrong, and half of it without help')}</small></li>
      <li data-way="down"><span className="pace-arrow" aria-hidden="true">▼</span><span><strong>{tr('Level down')}</strong> {tr('{count} hard talks in a row', { count: hardTalks })}</span>
        <small>{tr('Hard: more goes wrong than right')}</small></li>
      <li><span className="pace-arrow" aria-hidden="true">✓</span><span><strong>{tr('Free lookups')}</strong> {tr('Up to {percent}% of words stay free', { percent: freeLookupPercent })}</span>
        <small>{tr('Full translations and heavy lookups count as dense.')}</small></li>
    </ul>
  </>
}
