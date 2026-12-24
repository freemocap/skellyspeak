import type { ReactNode } from 'react'
import { InfoTip } from '../../components/controls/InfoTip'
import { useI18n } from '../../components/localization/i18n'
import { DIFFICULTY_LEVELS, type BehavioralShapingPolicy, type CurrencyLedgerEntry, type Difficulty, type VillageNpcView, type VillageView, type WorldCatalog } from '../../generated/contracts'
import { Coins, Hearts, Meter } from './Counters'
import { Glyph } from './PixelArt'
import { tierOf } from './residents'

/** The small signs of a village, each of which says what it is to whoever points at it,
 * presses it or reaches it by keyboard. Every number in them comes from the rules in force. */
function Sign({ label, title, sign, children }: { label: string; title: string; sign: ReactNode; children: ReactNode }) {
  return <InfoTip label={label} trigger={sign}><strong className="sign-title">{title}</strong>{children}</InfoTip>
}
/** How far something has got towards its next step, drawn and in words. */
const Towards = ({ share, children }: { share: number; children: ReactNode }) => <span className="sign-towards"><Meter share={share} /><span>{children}</span></span>

/** How close somebody has become to the learner. */
export function Friendship({ npc, name, policy }: { npc: VillageNpcView; name: string; policy: BehavioralShapingPolicy }) {
  const tr = useI18n()
  const { friendship_xp_per_heart: heart, friendship_xp_per_understood_turn: reply, friendship_xp_per_finished_visit: visit } = policy.growth
  const towards = npc.friendshipXp % heart
  const points = (count: number) => tr.number(count, { signDisplay: 'always' })
  return <Sign label={tr('Friendship: {count} hearts', { count: npc.hearts })} title={tr('Your friendship with {name}', { name })} sign={<Hearts level={npc.hearts} />}>
    <Towards share={towards / heart}>{tr('{done} of {total} points to the next heart', { done: towards, total: heart })}</Towards>
    <span>{tr('A reply they understand: {reply}. A finished visit: {visit}. Presents count too.', { reply: points(reply), visit: points(visit) })}</span>
  </Sign>
}

/** How far a visit has got: a mark for each reply, up to the goodbye. */
export function Replies({ said, whole, name, policy, difficulty }: { said: number; whole: number; name: string; policy: BehavioralShapingPolicy; difficulty: Difficulty }) {
  const tr = useI18n()
  const { coins_per_finished_visit: pay, coins_per_level_step: step } = policy.economy_rewards
  const done = Math.min(said, whole)
  const label = tr('Replies on this visit: {done} of {total}', { done, total: whole })
  return <Sign label={label} title={tr('This visit')} sign={<span className="visit-replies">
    {Array.from({ length: whole }, (_, index) => <span key={index} data-said={index < said ? '' : undefined}><Glyph name={index < said ? 'said' : 'unsaid'} /></span>)}
  </span>}>
    <Towards share={done / whole}>{label}</Towards>
    <span>{done < whole
      ? tr('After the last one {name} says goodbye, and the finished visit pays {coins} coins. You can stay and talk as long as you like.', { name, coins: pay + step * DIFFICULTY_LEVELS.indexOf(difficulty) })
      : tr('{name} has said goodbye. You can stay and talk as long as you like.', { name })}</span>
  </Sign>
}

/** What each entry in the account is called. */
export function useReasons(): (entry: CurrencyLedgerEntry) => string {
  const tr = useI18n()
  const favors: Record<string, string> = { firstMeeting: tr('New friend'), visitFinished: tr('Finished visit') }
  const reasons: Record<string, string> = {
    onboarding_stipend: tr('Welcome gift'), turn_understood: tr('Understood'), self_repair: tr('Own correction'), favor_completed: tr('Friendship'),
    variable_bonus: tr('Tip'), shop_purchase: tr('Shopping'), building_upgrade: tr('Building'),
  }
  return entry => favors[String(entry.metadata.kind)] ?? reasons[entry.reason] ?? tr('Other')
}

/** What a visit has earned so far, and what for. */
export function Earned({ entries }: { entries: readonly CurrencyLedgerEntry[] }) {
  const tr = useI18n()
  const called = useReasons()
  const total = entries.reduce((sum, entry) => sum + entry.delta, 0)
  if (total <= 0) return null
  const groups = new Map<string, { count: number; coins: number }>()
  for (const entry of entries) {
    const group = groups.get(called(entry)) ?? { count: 0, coins: 0 }
    groups.set(called(entry), { count: group.count + 1, coins: group.coins + entry.delta })
  }
  const label = tr('Earned on this visit: {count} coins', { count: total })
  return <span key={total} className="visit-earned"><Sign label={label} title={label} sign={<Coins amount={total} gained />}>
    <span className="sign-list">{[...groups].map(([name, { count, coins }]) => <span key={name}><span>{count > 1 ? `${name} × ${tr.number(count)}` : name}</span><b>{tr.number(coins, { signDisplay: 'always' })}</b></span>)}</span>
    <span>{tr('Coins buy things in the shop and build the village.')}</span>
  </Sign></span>
}

/** The level a village has reached, how it grows, and what the next ones open. */
export function VillageLevel({ village, catalog, sign }: { village: VillageView; catalog: WorldCatalog; sign: ReactNode }) {
  const tr = useI18n()
  const { town_xp_per_level: level, town_xp_per_understood_turn: reply, town_xp_per_purchase: purchase, town_xp_per_upgrade: upgrade } = catalog.behavioralShaping.growth
  const towards = village.townXp % level
  const points = (count: number) => tr.number(count, { signDisplay: 'always' })
  const later = new Map<number, string[]>()
  for (const { archetypeId, tier } of village.buildings) {
    const archetype = catalog.templates.location_archetypes.find(entry => entry.id === archetypeId)
    if (!archetype || tier > 0 || archetype.unlock_town_level <= village.townLevel) continue
    later.set(archetype.unlock_town_level, [...later.get(archetype.unlock_town_level) ?? [], tr(tierOf(archetype, 1).name)])
  }
  const named = new Intl.ListFormat(tr.browserLocale, { type: 'conjunction' })
  return <Sign label={tr('Village level {level}', { level: village.townLevel })} title={tr('Village level {level}', { level: village.townLevel })} sign={sign}>
    <Towards share={towards / level}>{tr('{done} of {total} points to level {next}', { done: towards, total: level, next: village.townLevel + 1 })}</Towards>
    <span>{tr('A reply they understand: {reply}. Something bought: {purchase}. A place improved: {upgrade}.', { reply: points(reply), purchase: points(purchase), upgrade: points(upgrade) })}</span>
    {later.size > 0 && <span className="sign-list">{[...later].sort(([a], [b]) => a - b).map(([needed, places]) => <span key={needed}><span>{tr('Level {level} opens', { level: needed })}</span><b>{named.format(places)}</b></span>)}</span>}
  </Sign>
}
