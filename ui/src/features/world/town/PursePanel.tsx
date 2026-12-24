import { useI18n } from '../../../components/localization/i18n'
import type { WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { Coins } from '../Counters'
import { Goods } from './Goods'
import { ScenePanel } from '../ScenePanel'

const LATEST = 6

/** Every way coins arrive, with the amounts the village really pays. */
function EarningsTable({ catalog }: { catalog: WorldCatalog }) {
  const tr = useI18n()
  const { economy_rewards: pay } = catalog.behavioralShaping
  const rows: [string, number][] = [
    [tr('A villager understands your reply'), pay.coins_per_understood_turn],
    [tr('You correct your own message'), pay.coins_per_self_repair],
    [tr('You finish a visit'), pay.coins_per_finished_visit],
    [tr('You meet somebody new'), pay.coins_per_first_meeting],
    [tr('A friendship gains a heart'), pay.coins_per_new_heart],
  ]
  return <table className="world-table"><tbody>{rows.map(([label, amount]) => <tr key={label}><th scope="row">{label}</th><td><Coins amount={amount} /></td></tr>)}</tbody></table>
}

/** What is in the bag, where coins come from, and the last few that came or went. */
export function PursePanel({ snapshot, catalog, onRules, onClose }: { snapshot: WorldSnapshot; catalog: WorldCatalog; onRules: () => void; onClose: () => void }) {
  const tr = useI18n()
  const reasons: Record<string, string> = {
    onboarding_stipend: tr('Welcome gift'), turn_understood: tr('Understood'), self_repair: tr('Own correction'), favor_completed: tr('Friendship'),
    variable_bonus: tr('Tip'), shop_purchase: tr('Shopping'), building_upgrade: tr('Building'),
  }
  const favors: Record<string, string> = { firstMeeting: tr('New friend'), visitFinished: tr('Finished visit') }
  return <ScenePanel label={tr('Bag and coins')} onClose={onClose} heading={<h2 className="world-heading">{tr('Bag and coins')}</h2>}>
    <Goods items={snapshot.inventory} catalog={catalog} label={tr('In your bag')} empty={tr('Your bag is empty. The shop sells things to give.')} />
    <section className="scene-panel-part" aria-label={tr('Earning coins')}>
      <h3 className="part-title">{tr('Earning coins')}</h3>
      <EarningsTable catalog={catalog} />
      <button type="button" className="world-link" onClick={onRules}>{tr('How the village works')}</button>
    </section>
    {snapshot.recentLedger.length > 0 && <section className="scene-panel-part" aria-label={tr('Latest')}>
      <h3 className="part-title">{tr('Latest')}</h3>
      <table className="world-table"><tbody>{snapshot.recentLedger.slice(0, LATEST).map(entry => <tr key={entry.id}>
        <th scope="row">{favors[String(entry.metadata.kind)] ?? reasons[entry.reason] ?? tr('Other')}</th>
        <td data-spent={entry.delta < 0 ? '' : undefined}>{tr.number(entry.delta, { signDisplay: 'always' })}</td>
      </tr>)}</tbody></table>
    </section>}
  </ScenePanel>
}
