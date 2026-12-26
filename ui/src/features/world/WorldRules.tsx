import type { ReactNode } from 'react'
import { difficultyLabel } from '../../components/controls/DifficultySelect'
import { useI18n } from '../../components/localization/i18n'
import { DIFFICULTY_LEVELS, type WorldCatalog } from '../../generated/contracts'
import { byWay, Coins } from './Counters'
import { tierOf } from './residents'
import { ScenePanel } from './ScenePanel'
import { Story } from './Story'

type Rule = [label: string, value: ReactNode]

const RING_PACES = [
  { days: 0, label: 'Off' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 7, label: 'Every week' },
  { days: 4, label: 'Twice a week' },
  { days: 2, label: 'Every 2 days' },
  { days: 1, label: 'Every day' },
] as const

/** Whose work the real places on the map are, as their licenses want it said; see content/world/WORLD_README.md. */
const PLACE_SOURCES = 'GeoNames (CC BY 4.0), Wikidata, Wikipedia (CC BY-SA 4.0)'

/** Every number the village uses to keep somebody practising, as it applies them.
 * A rule that is only planned stays off this page until it does something. */
export function WorldRules({ catalog, paceDays = 7, onSetRingPace, onClose }: {
  catalog: WorldCatalog
  paceDays?: number
  onSetRingPace?: (days: number) => void
  onClose: () => void
}) {
  const tr = useI18n()
  const { economy_rewards: pay, shop_pricing: shop, growth, near_miss: nearMiss, variable_rewards: tips, thorns, visits, policy_id } = catalog.behavioralShaping
  const percent = (share: number, sign: 'always' | 'auto' = 'auto') => tr.number(share / 100, { style: 'percent', signDisplay: sign })
  const patches = (count: number) => tr('{count} patches', { count })
  const points = (count: number) => tr.number(count, { signDisplay: 'always' })
  const gifts = catalog.templates.shop_items.map(item => item.npc_gift_bonus)
  const [least, most] = [Math.min(...gifts), Math.max(...gifts)]

  return <ScenePanel shape="sheet" label={tr('How the village works')} onClose={onClose} heading={<>
    <h2 className="world-heading">{tr('How the village works')}</h2>
    <p className="world-note">{tr('Every reward and chance in the village is listed here. Prices are on the shelves and in the plans.')}</p>
  </>}>
    <section className="rules-part rules-story" aria-label={tr('Babel Brambles')}><h3 className="part-title">{tr('Babel Brambles')}</h3><Story /></section>
    {onSetRingPace && (
      <section className="rules-part" aria-label={tr('Living rings')}>
        <h3 className="part-title">{tr('Living rings')}</h3>
        <div className="rules-pace-row">
          <label htmlFor="world-ring-pace">{tr('Ring pace')}</label>
          <select
            id="world-ring-pace"
            className="world-button"
            value={paceDays}
            onChange={event => onSetRingPace(Number(event.target.value))}
          >
            {RING_PACES.map(option => (
              <option key={option.days} value={option.days}>{tr(option.label)}</option>
            ))}
          </select>
        </div>
        <p className="world-note">{tr('Talk anywhere inside a ring to keep it glowing. Idle rings lose their outermost place after one grace day; hearts, buildings, friends, and coins are never lost.')}</p>
      </section>
    )}
    <div className="rules-column"><RuleTable title={tr('Babel brambles')} rows={[
      [tr('A villager understands your reply'), patches(1)],
      [tr('A whole visit, whatever was understood, at least'), patches(thorns.whole_visit_at_least)],
      [tr('Left for a talk with whoever is stuck there'), patches(thorns.left_for_their_own_talk)],
      [tr('Answers you pick that let go of one patch together'), tr.number(thorns.picked_lines_per_patch)],
      ...catalog.templates.location_archetypes.filter(place => place.thorns > 0).map((place): Rule => [tr(tierOf(place, 1).name), patches(place.thorns)]),
    ]}>{tr('They let go around whoever you talk with, or around the next place once theirs is open.')}</RuleTable>
    <RuleTable title={tr('Earning coins')} rows={[
      ...byWay(tr, pay.coins_per_message).map(([label, amount]): Rule => [label, <Coins amount={amount} />]),
      [tr('You correct your own message'), <Coins amount={pay.coins_per_self_repair} />],
      [tr('You look something up'), <Coins amount={pay.coins_per_lookup} />],
      [tr('You look into what the AI did'), <Coins amount={pay.coins_per_inspection} />],
      [tr('You say something aloud in practice'), <Coins amount={pay.coins_per_practice} />],
      [tr('You decide something for somebody'), <Coins amount={pay.coins_per_wish} />],
      [tr('You say goodbye yourself'), <Coins amount={pay.coins_per_goodbye} />],
      [tr('You give a present'), <Coins amount={pay.coins_per_gift} />],
      [tr('You finish a visit'), <Coins amount={pay.coins_per_finished_visit} />],
      [tr('Extra on that for each level above {easiest}', { easiest: tr(difficultyLabel(DIFFICULTY_LEVELS[0])) }), <Coins amount={pay.coins_per_level_step} />],
      [tr('A friendship gains a heart'), <Coins amount={pay.coins_per_new_heart} />],
      ...(tips.enabled ? tips.drop_table.map((tip): Rule => [tr('{tip}: comes with {share} of messages to villagers', { tip: tr(tip.label), share: percent(tip.probability * 100) }), <Coins amount={tip.coin_amount} />]) : []),
    ]} /></div>
    <div className="rules-column"><RuleTable title={tr('Spending coins')} rows={[
      [tr('Asking for something in the language'), percent(-shop.target_language_discount_percent)],
      ...catalog.templates.menu.map((served): Rule => [tr(catalog.phrasebook.phrases.find(({ id }) => id === served.phrase)!.meaning), <Coins amount={served.price} />]),
    ]}>{tr('In the shop and in the café you buy by saying so. In the café nobody goes without for want of coins.')}</RuleTable>
    <RuleTable title={tr('Visits')} rows={[
      [tr('Replies before a villager says goodbye'), tr.number(visits.replies)],
      [tr('At the welcome center'), tr.number(visits.guide_replies)],
      [tr('An unfinished visit waits for you'), tr.number(visits.resume_within_hours, { style: 'unit', unit: 'hour', unitDisplay: 'long' })],
      [tr('Visits with most replies understood before the next level is offered'), tr.number(visits.next_level_after)],
    ]}>{tr('With somebody who is stuck, a visit goes on until they are free. Saying goodbye ends any visit, and you can always stay longer.')}</RuleTable>
    <RuleTable title={tr('Friendship')} rows={[
      [tr('A villager understands your reply'), points(growth.friendship_xp_per_understood_turn)],
      [tr('You finish a visit'), points(growth.friendship_xp_per_finished_visit)],
      [tr('You buy by asking'), points(shop.target_language_friendship_bonus)],
      [tr('You buy by pointing'), points(shop.gesture_friendship_bonus)],
      [tr('You give a present'), least === most ? points(most) : tr('{least} to {most}', { least: points(least), most: points(most) })],
      [tr('Points for one heart'), tr.number(growth.friendship_xp_per_heart)],
    ]} />
    </div>
    <p className="world-note rules-foot">{tr('The village points out an improvement once you are within {share} of its price.', { share: percent(nearMiss.surface_when_within_percent) })}<br />{tr('Rules in force: {id}', { id: policy_id })}<br />{tr('Names and facts of places: {sources}', { sources: PLACE_SOURCES })}</p>
  </ScenePanel>
}

function RuleTable({ title, rows, children }: { title: string; rows: readonly Rule[]; children?: ReactNode }) {
  return <section className="rules-part" aria-label={title}>
    <h3 className="part-title">{title}</h3>
    <table className="world-table"><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
    {children && <p className="world-note">{children}</p>}
  </section>
}
