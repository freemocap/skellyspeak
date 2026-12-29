import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { Coins, Meter } from '../Counters'
import { Glyph } from '../PixelArt'
import { rankGains, townNames, type Gain, type NearMiss, type NetNode } from './net'

/** Four steps, of which so many are taken. What holds them says so in words. */
export const Pips = ({ level }: { level: number }) =>
  <span className="net-pips" aria-hidden="true">{[1, 2, 3, 4].map(step => <i key={step} data-on={step <= level ? '' : undefined} />)}</span>

/** What a step brings, then what it costs, and how many coins are still missing for it. `before` says what has to come
 * first, as long as something does. */
export function Offer({ goal = null, gains, name, price, coins, busy, before = null, onBuy }: {
  goal?: ReactNode
  gains: readonly Gain[]
  name: string
  price: number
  coins: number
  busy: boolean
  before?: string | null
  onBuy: () => void
}) {
  const tr = useI18n()
  const short = Math.max(0, price - coins)
  return <div className="net-offer" data-ready={!before && short === 0 ? '' : undefined}>
    {goal}
    {gains.length > 0 && <ul className="net-gains">{gains.map(({ sign, text }) => <li key={text}><Glyph name={sign} scale={1} /><span>{text}</span></li>)}</ul>}
    <div className="net-price">
      <button type="button" className="world-button primary" disabled={busy || before !== null || short > 0} onClick={onBuy}><span>{name}</span><Coins amount={price} small /></button>
      {before !== null ? <span className="net-short">{before}</span>
        : short > 0 && <span className="net-short"><Meter share={coins / price} /><span>{tr('{count} more coins', { count: short })}</span></span>}
    </div>
  </div>
}

/** The town that is a little too far away, and the rank from which on it is not, unless that is the next one. */
export function Miss({ miss, next }: { miss: NearMiss; next: number | null }) {
  const tr = useI18n(), { shortKm: km, otherName, rankThatReaches: rank } = miss
  return <p className="net-goal"><strong>{tr('{km} km short of {town}', { km, town: townNames(tr, [otherName]) })}</strong>
    {rank !== null && rank !== next && <small>{tr('Rank {rank} reaches it', { rank })}</small>}</p>
}

/** The next rank of a town: which town it is short of, what the rank brings, and its price. A card has room for two things
 * (`brief`): the town that this rank reaches says what longer links are for, and one that only a later rank reaches can wait. */
export function RankOffer({ hub, miss, coins, busy, brief = false, onUpgrade }: { hub: NetNode; miss: NearMiss | null; coins: number; busy: boolean; brief?: boolean; onUpgrade: (villageId: string) => void }) {
  const tr = useI18n(), rank = hub.upgradeCost > 0 ? hub.rank + 1 : null
  const near = brief && rank !== null && miss?.rankThatReaches !== rank ? null : miss, goal = near && <Miss miss={near} next={rank} />
  if (rank === null) return goal
  const gains = rankGains(tr, hub).filter(({ sign }) => !(brief && near && sign === 'strand'))
  return <Offer goal={goal} gains={gains} name={tr('Rank {rank}', { rank })} price={hub.upgradeCost} coins={coins} busy={busy} onBuy={() => onUpgrade(hub.villageId)} />
}
