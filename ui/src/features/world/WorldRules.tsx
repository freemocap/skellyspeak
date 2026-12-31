import type { ReactNode } from 'react'
import { difficultyLabel } from '../../components/controls/DifficultySelect'
import { Gift } from '../../components/controls/Gift'
import { SourceLink } from '../../components/controls/SourceLink'
import { useI18n } from '../../components/localization/i18n'
import { DIFFICULTY_LEVELS, type WorldCatalog } from '../../generated/contracts'
import { useSettingsStore } from '../../state/settings/settings'
import { byWay, Coins } from './Counters'
import { Glyph } from './PixelArt'
import { tierOf } from './residents'
import { ScenePanel } from './ScenePanel'
import { Story } from './Story'
import { more, placeNames } from './town-range'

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
const SKY_SOURCES = 'Yale Bright Star Catalogue, NASA GIBS (VIIRS)'
const LAND_SOURCES = 'Natural Earth, NOAA ETOPO 2022, NASA MODIS (MCD12)'

/** Every number the village uses to keep somebody practising, as it applies them, one subject open at a time.
 * A rule that is only planned stays off this page until it does something. */
export function WorldRules({ catalog, paceDays = 7, onSetRingPace, onClose }: {
  catalog: WorldCatalog
  paceDays?: number
  onSetRingPace?: (days: number) => void
  onClose: () => void
}) {
  const tr = useI18n()
  const { economy_rewards: pay, shop_pricing: shop, growth, near_miss: nearMiss, variable_rewards: tips, thorns, visits, difficulty, gym, cafe, garden, square, policy_id } = catalog.behavioralShaping
  const own = useSettingsStore(state => state.settings?.pacing)
  const { town_range: range } = catalog.behavioralShaping, places = placeNames(tr)
  const percent = (share: number, sign: 'always' | 'auto' = 'auto') => tr.number(share / 100, { style: 'percent', signDisplay: sign })
  const patches = (count: number) => tr('{count} patches', { count })
  const points = (count: number) => tr.number(count, { signDisplay: 'always' })
  const gifts = catalog.templates.shop_items.map(item => item.npc_gift_bonus)
  const [least, most] = [Math.min(...gifts), Math.max(...gifts)], found = square.steps.map(step => step.at_once)

  return <ScenePanel shape="sheet" label={tr('How the village works')} onClose={onClose} heading={<h2 className="world-heading">{tr('How the village works')}</h2>}>
    <Story />
    <div className="rules folds">
      <RuleTable title={tr('Babel brambles')} rows={[
        [tr('Each reply they understand'), patches(1)],
        [tr('A whole visit, at least'), patches(thorns.whole_visit_at_least)],
        [tr('Kept for the person stuck there'), patches(thorns.left_for_their_own_talk)],
        [tr('Picked answers for one patch'), tr.number(thorns.picked_lines_per_patch)],
        ...catalog.templates.location_archetypes.filter(place => place.thorns > 0).map((place): Rule => [tr(tierOf(place, 1).name), patches(place.thorns)]),
      ]}>{tr('Talks with guests bring coins, and clear no brambles.')}</RuleTable>
      <RuleTable title={tr('Range')} rows={[
        [tr('All brambles cleared'), more(tr, range.cleared)],
        ...range.places.map(({ role, percent }): Rule => [places[role], more(tr, percent)]),
        [tr('Each improvement, and each bag'), more(tr, range.improvement)],
      ]}>{tr('For its land and its links.')}</RuleTable>
      <RuleTable title={tr('Earning coins')} rows={[
        ...byWay(tr, pay.coins_per_message).map(([label, amount]): Rule => [label, <Coins amount={amount} />]),
        [tr('Correct your own message'), <Coins amount={pay.coins_per_self_repair} />],
        [tr('Look up a word'), <Coins amount={pay.coins_per_lookup} />],
        [tr('Look into the AI'), <Coins amount={pay.coins_per_inspection} />],
        [tr('Speak in Practice'), <Coins amount={pay.coins_per_practice} />],
        [tr('Paid takes of one line a day'), tr.number(pay.paid_takes_per_line_a_day)],
        [tr('Decide something for them'), <Coins amount={pay.coins_per_wish} />],
        [tr('Say goodbye'), <Coins amount={pay.coins_per_goodbye} />],
        [tr('Give a present'), <Coins amount={pay.coins_per_gift} />],
        [tr('Finish a visit'), <Coins amount={pay.coins_per_finished_visit} />],
        [tr('Extra for each level above {easiest}', { easiest: tr(difficultyLabel(DIFFICULTY_LEVELS[0])) }), <Coins amount={pay.coins_per_level_step} />],
        [tr('Gain a heart'), <Coins amount={pay.coins_per_new_heart} />],
        ...(tips.enabled ? tips.drop_table.map((tip): Rule => [tr('{tip}: {share} of messages', { tip: tr(tip.label), share: percent(tip.probability * 100) }), <Coins amount={tip.coin_amount} />]) : []),
      ]} />
      <RuleTable title={tr('Gym')} rows={[
        [tr('Build it on an empty lot'), <Coins amount={gym.price} />],
        [tr('Punching bag'), <Coins amount={gym.equipment.bag} />],
        [tr('Speed bag'), <Coins amount={gym.equipment.speed_bag} />],
        [tr('Lift a line'), <Coins amount={gym.coins_per_lift} />],
        [tr('Lift a new or rested line'), <Coins amount={gym.coins_per_rested_lift} />],
        ...([['Bronze', gym.medals.bronze], ['Silver', gym.medals.silver], ['Gold', gym.medals.gold]] as const).map(([medal, { from_percent, coins }]): Rule => [tr('{medal}, from {share}', { medal: tr(medal), share: percent(from_percent) }), <Coins amount={coins} />]),
        [tr('Purse for each line'), <Coins amount={gym.purse_per_line} />],
        [tr('Score for each lamp'), gym.lamps_from_percent.map(share => percent(share)).join(' · ')],
        [tr('Days of rest, each time it goes well'), gym.rest_days.map(days => tr.number(days)).join(' · ')],
        [tr('A combination, from {share}', { share: percent(gym.bag.from_percent) }), <Coins amount={gym.bag.coins_per_combo} />],
        [tr('A combination, from {share}', { share: percent(gym.bag.clean_from_percent) }), <Coins amount={gym.bag.coins_per_clean_combo} />],
        [tr('Right words for a coin'), tr.number(gym.speed_bag.right_per_coin)],
        [tr('A new record at a bag'), <Coins amount={gym.bag.coins_for_a_record} />],
      ]}>{tr('Looking at covered words empties the purse. The rest is yours.')}</RuleTable>
      <RuleTable title={tr('Garden')} rows={[
        [tr('A word that has grown'), <Coins amount={garden.coins.grown} />],
        [tr('Pick the flower'), <Coins amount={garden.coins.flower} />],
        [tr('Beetles freed for a coin, slingshot'), tr.number(garden.coins.freed_per_coin.slingshot)],
        [tr('Beetles freed for a coin, megaphone'), tr.number(garden.coins.freed_per_coin.megaphone)],
        [tr('A word said right while watering'), <Coins amount={garden.coins.per_watered} />],
        [tr('More beetles than ever before'), <Coins amount={garden.coins.record} />],
        [tr('Days of rest, each time it grows'), garden.rest_days.map(days => tr.number(days)).join(' · ')],
      ]}>{tr('Words you look up in talks are planted.')}</RuleTable>
      <RuleTable title={tr('Café')} rows={[
        [tr('A guest served right at once'), <Coins amount={cafe.coins_at_once} />],
        [tr('A guest served later'), <Coins amount={cafe.coins_later} />],
        [tr('Saying an order back'), <Coins amount={cafe.coins_for_a_tip} />],
        [tr('Every guest right at once'), <Coins amount={cafe.coins_for_all_at_once} />],
        [tr('Right by ear, for longer orders'), `${tr.number(cafe.up_from)} / ${tr.number(cafe.guests_per_shift)}`],
        [tr('A guest in the rush'), <Coins amount={cafe.rush.coins_per_guest} />],
        [tr('A new record in the rush'), <Coins amount={cafe.rush.coins_for_a_record} />],
      ]}>{tr('Reading along costs nothing.')}</RuleTable>
      <RuleTable title={tr('Square')} rows={[
        [tr('Found at once, more when harder'), <Coins amount={Math.min(...found)} most={Math.max(...found)} />],
        [tr('Found later'), <Coins amount={square.coins.later} />],
        [tr('Extra for sooner, without reading'), <Coins amount={square.coins.early} />],
        [tr('All of them at once'), <Coins amount={square.coins.all_at_once} />],
        [tr('A better round than ever before'), <Coins amount={square.coins.record} />],
        [tr('Wrong ones until that person waves'), tr.number(square.waves_after)],
      ]}>{tr('Reading along costs nothing.')}</RuleTable>
      <RuleTable title={tr('Prices')} rows={[
        [tr('Discount for asking'), percent(-shop.target_language_discount_percent)],
        ...catalog.templates.menu.map((served): Rule => [tr(catalog.phrasebook.phrases.find(({ id }) => id === served.phrase)!.meaning), <Coins amount={served.price} />]),
        [tr('An improvement is pointed out at this share of its price'), percent(100 - nearMiss.surface_when_within_percent)],
      ]}>{tr('Ask to buy. The café serves you without coins too.')}</RuleTable>
      <RuleTable title={tr('Visits')} rows={[
        [tr('Replies in a visit'), tr.number(visits.replies)],
        [tr('At the welcome center'), tr.number(visits.guide_replies)],
        [tr('An unfinished visit waits'), tr.number(visits.resume_within_hours, { style: 'unit', unit: 'hour', unitDisplay: 'long' })],
      ]}>{tr('Say goodbye to end a visit.')}</RuleTable>
      <RuleTable title={tr('Difficulty')} rows={[
        [tr('Good talks in a row for a level up'), tr.number(difficulty.speeds[own?.speed ?? 'normal'].good_talks)],
        [tr('Hard talks in a row for a level down'), tr.number(difficulty.speeds[own?.speed ?? 'normal'].hard_talks)],
        [tr('Steps easier after {time} away', { time: tr.number(difficulty.after_a_break.days, { style: 'unit', unit: 'day', unitDisplay: 'long' }) }), tr.number(difficulty.after_a_break.steps)],
        [tr('Steps easier in a new variety'), tr.number(difficulty.new_variety_below)],
      ]} />
      <RuleTable title={tr('Friendship')} rows={[
        [tr('Each reply they understand'), points(growth.friendship_xp_per_understood_turn)],
        [tr('Finish a visit'), points(growth.friendship_xp_per_finished_visit)],
        [tr('Buy by asking'), points(shop.target_language_friendship_bonus)],
        [tr('Buy by pointing'), points(shop.gesture_friendship_bonus)],
        [tr('Give a present'), least === most ? points(most) : tr('{least} to {most}', { least: points(least), most: points(most) })],
        [tr('Points for one heart'), tr.number(growth.friendship_xp_per_heart)],
      ]} />
      {onSetRingPace && <Fold title={tr('Living rings')}>
        <label className="rules-pace one-row"><span>{tr('Ring pace')}</span>
          <select className="world-button" value={paceDays} onChange={event => onSetRingPace(Number(event.target.value))}>
            {RING_PACES.map(option => <option key={option.days} value={option.days}>{tr(option.label)}</option>)}
          </select>
        </label>
        <p className="world-note">{tr('Talk inside a ring to keep it. Hearts and coins stay.')}</p>
      </Fold>}
      <Fold title={tr('Sources')}>
        <p className="world-note">{tr('Rules: {id}', { id: policy_id })} · <SourceLink path="content/policies/behavioral-shaping.yaml">{tr('Source code')}</SourceLink><br />{tr('Map: {sources}', { sources: LAND_SOURCES })}<br />{tr('Places: {sources}', { sources: PLACE_SOURCES })}<br />{tr('Sky: {sources}', { sources: SKY_SOURCES })}</p>
      </Fold>
    </div>
    <Gift />
  </ScenePanel>
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return <details name="village-rules" aria-label={title}><summary><Glyph name="onward" />{title}</summary><div>{children}</div></details>
}

function RuleTable({ title, rows, children }: { title: string; rows: readonly Rule[]; children?: ReactNode }) {
  return <Fold title={title}>
    <table className="world-table"><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
    {children && <p className="world-note">{children}</p>}
  </Fold>
}
