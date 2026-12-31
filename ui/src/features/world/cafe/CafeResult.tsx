import { useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { CafeResultView } from '../../../generated/contracts'
import { Coins } from '../Counters'
import { LineList } from '../lines/LineList'
import { useFew } from '../lines/useFew'
import { Glyph } from '../PixelArt'
import { Wants } from './Bubble'
import { Menu } from './CafeDoor'
import type { Lines } from './goods'
import type { Ordered } from './useCafe'

/** What a shift came to: who was served, what it paid, and what is new on the menu. */
export function CafeResult({ result: { cafe, rush, served, atOnce, tips, coins, record, newly }, ordered, lines, trouble, onAgain, onLeave }: {
  result: CafeResultView
  /** What was ordered. Those that were brought something else are there at once, because their orders are worth another look. */
  ordered: readonly Ordered[]
  lines: Lines
  /** Why something could not be heard. */
  trouble?: ReactNode
  onAgain: (rush: boolean) => void
  onLeave: () => void
}) {
  const tr = useI18n()
  const notes = [
    !rush && atOnce > 0 ? tr('{count} right at once', { count: atOnce }) : null,
    tips > 0 ? tr('{count} tips', { count: tips }) : null,
    record ? tr('New record') : rush && cafe.bestRush !== null ? tr('Best {count}', { count: cafe.bestRush }) : null,
  ].filter(note => note !== null)
  const all = [...ordered].sort((one, other) => other.misses - one.misses || Number(one.served) - Number(other.served) || one.guest.nth - other.guest.nth).map(({ guest, misses }) => ({ text: guest.text, varietyId: lines.varietyId, wants: guest.wants, misses }))
  const missed = useFew(all.filter(({ misses }) => misses > 0)), [open, setOpen] = useState(false), list = open ? { lines: all } : missed
  return <div className="gym-board"><section className="world-frame gym-result cafe-result" aria-label={tr('Shift')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{tr('{count} guests served', { count: served })}</h2>
        {notes.length > 0 && <p className="world-note">{notes.join(' · ')}</p>}
      </div>
      <Coins amount={coins} signed />
    </div>
    {list.lines.length > 0 && <>
      <div className="gym-ahead one-row"><strong>{tr('What they ordered')}</strong><HelpSwitches {...lines.help} /></div>
      <LineList label={tr('What they ordered')} {...list} about={lines.about} shown={lines.help.shown} language={lines.language} voice={lines.voice}
        lead={({ misses }) => <span className="cafe-came" data-misses={misses > 0 ? '' : undefined} role="img" aria-label={misses > 0 ? tr('Not that') : tr('Right at once')}><Glyph name={misses > 0 ? 'cross' : 'heart'} /></span>}>{({ wants }) => <Wants wants={wants} />}</LineList>
    </>}
    {!open && !missed.onMore && missed.lines.length < all.length && <button type="button" className="world-link gym-more" onClick={() => setOpen(true)}>{tr('What they ordered')}</button>}
    {newly.length > 0 && <Menu label={tr('New on the menu')} title={tr('New on the menu')} goods={newly} lines={lines} switches={list.lines.length === 0} />}
    {trouble}
    <footer>
      <button type="button" className="world-button primary" onClick={() => onAgain(rush)} autoFocus>{rush ? tr('Another rush') : tr('Another shift')}</button>
      {cafe.rushOpen && <button type="button" className="world-button" onClick={() => onAgain(!rush)}>{rush ? tr('Without a clock') : tr('Rush')}</button>}
      <button type="button" className="world-button" onClick={onLeave}>{tr('Leave')}</button>
    </footer>
  </section></div>
}
