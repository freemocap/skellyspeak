import type { ReactNode } from 'react'
import { useI18n } from '../../components/localization/i18n'
import type { RangePart, TownRange } from '../../generated/contracts'
import type { GlyphName } from './art/glyphs'
import { Coins } from './Counters'
import { Glyph } from './PixelArt'
import { gameSign, gamesIn, isGame, more, placeNames } from './town-range'

/** A sign that stands for itself: whoever points at it, or cannot see it, is told what it is. */
const Sign = ({ name, says }: { name: GlyphName; says: string }) => <span role="img" aria-label={says} title={says}><Glyph name={name} scale={1.5} /></span>

/** The games that a town has, as small signs. */
export function GameSigns({ range }: { range: TownRange | null | undefined }) {
  const tr = useI18n(), names = placeNames(tr), games = gamesIn(range)
  return games.length > 0 ? <span className="game-signs">{games.map(role => <Sign key={role} name={gameSign(role)} says={names[role]} />)}</span> : null
}

/** How much farther a town reaches, in one line, with the signs of its games. It opens into what that is made of, and into
 * what would make it more: how much is still to be cleared, and what each place would add that is not there yet. */
export function RangeFold({ range, children }: { range: TownRange; children?: ReactNode }) {
  const tr = useI18n(), names = placeNames(tr), { percent, cleared, places, improvements } = range
  const part = (name: string, { done, all, percent, most }: RangePart) => <tr data-counts={percent > 0 ? '' : undefined}>
    <th scope="row">{name}</th><td>{tr.number(done)}/{tr.number(all)}</td>
    <td>{more(tr, percent || most)}{percent > 0 && percent < most && <small> / {tr.number(most / 100, { style: 'percent' })}</small>}</td>
  </tr>
  return <div className="folds town-range">
    <details><summary><Glyph name="onward" /><span>{tr('Range ×{times}', { times: tr.number(1 + percent / 100, { maximumFractionDigits: 2 }) })}</span><GameSigns range={range} /></summary>
      <table className="world-table"><tbody>
        {part(tr('Cleared'), cleared)}
        {places.map(({ role, state, percent, price }) => <tr key={role} data-counts={state === 'open' ? '' : undefined}>
          <th scope="row"><span>{names[role]}{isGame(role) && <Glyph name={gameSign(role)} scale={1.5} />}</span></th>
          <td>{state === 'lot' && price !== null ? <Coins amount={price} small /> : state === 'stuck' && <Sign name="thorn" says={tr('Brambles')} />}</td>
          <td>{more(tr, percent)}</td>
        </tr>)}
        {part(tr('Improvements'), improvements)}
      </tbody></table>
      {children && <p className="world-note">{children}</p>}
    </details>
  </div>
}
