import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { GymPolicy, GymStation, GymView } from '../../../generated/contracts'
import { useWorldStore } from '../../../state/world/world'
import { stationPicture } from '../art/boxing'
import { Coins } from '../Counters'
import { HowTo, HowToKey, useHowTo, type Step } from '../HowTo'
import { PixelArt } from '../PixelArt'
import { more } from '../town-range'
import { STATIONS } from './choices'

/** What each thing in the gym is called. */
export const STATION_NAMES: Record<GymStation, string> = { bar: 'Barbell', bag: 'Punching bag', speed_bag: 'Speed bag' }

export const priceOf = (policy: GymPolicy, station: GymStation): number => station === 'bar' ? 0 : policy.equipment[station]

/** The gym before a round: everything there is to do in it, side by side, and what there is to choose for the one that is
 * chosen. Whatever is not there yet says what it costs, and is added from here. */
export function GymHall({ view, policy, station, onStation, coins, title, steps, played, adding, onAdd, note, ready = true, beginning, onBegin, children }: {
  view: GymView | null
  policy: GymPolicy
  station: GymStation
  onStation: (station: GymStation) => void
  coins: number
  /** What one does there, in a few words. */
  title: string
  steps: readonly Step[]
  /** How often it was done before. */
  played: number | null
  adding: boolean
  onAdd: () => void
  /** Why it cannot begin now, or when it is worth it again. */
  note?: ReactNode
  ready?: boolean
  /** What the way in says. */
  beginning: string
  onBegin: () => void
  /** What there is to choose. */
  children: ReactNode
}) {
  const tr = useI18n()
  const how = useHowTo(played)
  // Whatever hangs in the gym makes the town reach farther as well.
  const farther = useWorldStore(state => state.catalog?.behavioralShaping.town_range.improvement)
  const has = view?.equipment.includes(station) ?? false, price = priceOf(policy, station), short = price - coins
  const best = (one: GymStation) => !view ? null
    : one === 'bar' ? view.bestRound !== null ? tr.number(view.bestRound / 100, { style: 'percent' }) : null
    : one === 'bag' ? view.bestBag !== null ? tr.number(view.bestBag / 100, { style: 'percent' }) : null
    : view.bestSpeed !== null ? tr('{count} a minute', { count: view.bestSpeed }) : null
  return <div className="gym-board"><section className="world-frame gym-door gym-hall" aria-label={tr('Gym')}>
    <div className="gym-stations" role="group" aria-label={tr('In this gym')}>{STATIONS.map(one => {
      const stands = view?.equipment.includes(one) ?? one === 'bar'
      return <button key={one} type="button" className="world-button gym-station" aria-pressed={one === station} data-there={stands ? '' : undefined} onClick={() => onStation(one)}>
        <PixelArt art={stationPicture(one)} />
        <span>{tr(STATION_NAMES[one])}</span>
        <small>{stands ? best(one) ?? ' ' : <Coins amount={priceOf(policy, one)} />}</small>
      </button>
    })}</div>
    <div className="gym-door-head one-row"><h2 className="world-heading">{title}</h2><HowToKey {...how} /></div>
    {how.shown && <HowTo steps={steps} />}
    {has && children}
    {has && note && <p className="world-note">{note}</p>}
    {!has && farther !== undefined && <p className="world-note">{tr('Range {share}', { share: more(tr, farther) })}</p>}
    {has ? <button type="button" className="world-button primary" disabled={!view || !ready} onClick={onBegin}>{beginning}</button>
      : view && <button type="button" className="world-button primary" disabled={adding || short > 0} onClick={onAdd}>
        {short > 0 ? <>{tr('Still missing')}<Coins amount={short} /></> : <>{tr('Add it to the gym')}<Coins amount={price} /></>}</button>}
  </section></div>
}
