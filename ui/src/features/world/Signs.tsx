import { useMemo, type ReactNode } from 'react'
import { InfoTip } from '../../components/controls/InfoTip'
import { useI18n } from '../../components/localization/i18n'
import { DIFFICULTY_LEVELS, type BehavioralShapingPolicy, type CurrencyLedgerEntry, type Difficulty, type VillageNpcView, type VillageView, type WorldCatalog } from '../../generated/contracts'
import { openPlaces } from '../../domain/world/economy'
import { Coins, Hearts, Meter, Patches } from './Counters'
import { petalsOf } from './art/stage'
import { thicket } from './art/thorns'
import { Glyph, PixelArt } from './PixelArt'
import { archetypeOf, regionOf, tierOf } from './residents'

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

/** How far a visit has got, and what it has brought: a mark for each reply up to the goodbye,
 * and a drop in place of the mark for each one that was understood. */
export function Replies({ said, whole, understood, earned, name, policy, difficulty }: { said: number; whole: number; understood: number; earned: readonly CurrencyLedgerEntry[]; name: string; policy: BehavioralShapingPolicy; difficulty: Difficulty }) {
  const tr = useI18n()
  const called = useReasons()
  const { coins_per_finished_visit: pay, coins_per_level_step: step } = policy.economy_rewards
  const done = Math.min(said, whole)
  const label = tr('Replies on this visit: {done} of {total}', { done, total: whole })
  const groups = new Map<string, { count: number; coins: number }>()
  for (const entry of earned) {
    const group = groups.get(called(entry)) ?? { count: 0, coins: 0 }
    groups.set(called(entry), { count: group.count + 1, coins: group.coins + entry.delta })
  }
  const mark = (index: number) => index < Math.min(understood, said) ? 'drop' : index < said ? 'said' : 'unsaid'
  return <Sign label={label} title={tr('This visit')} sign={<span className="visit-replies">
    {Array.from({ length: whole }, (_, index) => <span key={index} data-said={index < said ? '' : undefined} data-mark={mark(index)}><Glyph key={mark(index)} name={mark(index)} /></span>)}
  </span>}>
    <Towards share={done / whole}>{label}</Towards>
    <span>{tr('A drop marks a reply that {name} understood.', { name })}</span>
    {groups.size > 0 && <span className="sign-list">{[...groups].map(([reason, { count, coins }]) => <span key={reason}><span>{count > 1 ? `${reason} × ${tr.number(count)}` : reason}</span><Coins amount={coins} /></span>)}</span>}
    <span>{done < whole
      ? tr('After the last one {name} says goodbye, and the finished visit pays {coins} coins. You can stay and talk as long as you like.', { name, coins: pay + step * DIFFICULTY_LEVELS.indexOf(difficulty) })
      : tr('{name} has said goodbye. You can stay and talk as long as you like.', { name })}</span>
  </Sign>
}

/** A hedge as long as there are patches: brambles where they still hold on, flowers where not. */
function Hedge({ village, catalog, gone, all }: { village: VillageView; catalog: WorldCatalog; gone: number; all: number }) {
  const region = regionOf(catalog, village)
  const clumps = useMemo(() => {
    const petals = petalsOf(region.look)
    return Array.from({ length: all }, (_, index) => ({ bare: thicket('low', index * 4 + 1).art, flowering: thicket('low', index * 4 + 1, petals[index % petals.length]).art }))
  }, [region, all])
  return <span className="visit-hedge" aria-hidden="true">{clumps.map(({ bare, flowering }, index) => <span key={index}><PixelArt key={index < gone ? 'gone' : 'here'} art={index < gone ? flowering : bare} scale={1} className={index < gone ? 'let-go' : ''} /></span>)}</span>
}

/** The thorns that let go when somebody understands the learner: around themselves for as long as
 * they are stuck, and then around whoever is next. In numbers, or as a `hedge` where there is room. */
export function ThornsLeft({ village, npc, name, catalog, hedge = false }: { village: VillageView; npc: VillageNpcView; name: string; catalog: WorldCatalog; hedge?: boolean }) {
  const tr = useI18n()
  const place = village.buildings.find(({ slotId }) => slotId === npc.clears)
  if (!place) return null
  const { cleared: gone, thorns: all } = place
  const label = tr('Thorns: {gone} of {all} patches gone', { gone, all })
  return <Sign label={label} title={tr('Thorns around: {place}', { place: tr(tierOf(archetypeOf(catalog, place.archetypeId), 1).name) })} sign={hedge ? <Hedge village={village} catalog={catalog} gone={gone} all={all} /> : <Patches gone={gone} all={all} />}>
    <Towards share={gone / all}>{label}</Towards>
    <span>{tr('Every reply {name} understands makes one more patch let go.', { name })}</span>
  </Sign>
}

/** What each entry in the account is called. */
export function useReasons(): (entry: CurrencyLedgerEntry) => string {
  const tr = useI18n()
  const kinds: Record<string, string> = {
    message: tr('Message'), lookup: tr('Looked something up'), inspection: tr('Looked into the AI'), practice: tr('Practice'), wish: tr('Decided something'),
    firstMeeting: tr('New friend'), visitFinished: tr('Finished visit'),
  }
  const reasons: Record<string, string> = {
    onboarding_stipend: tr('Welcome gift'), turn_understood: tr('Understood'), self_repair: tr('Own correction'), favor_completed: tr('Friendship'),
    variable_bonus: tr('Tip'), shop_purchase: tr('Shopping'), building_upgrade: tr('Building'),
  }
  return entry => kinds[String(entry.metadata.kind)] ?? reasons[entry.reason] ?? tr('Other')
}

/** How much of a village is open, and how far the thorns are gone from the rest of it. */
export function VillageOpen({ village, catalog, sign }: { village: VillageView; catalog: WorldCatalog; sign: ReactNode }) {
  const tr = useI18n()
  const { open, all } = openPlaces(village)
  const label = tr('{open} of {all} places open', { open, all })
  const closed = village.buildings.filter(({ tier }) => tier < 1).sort((one, other) => one.thorns - one.cleared - (other.thorns - other.cleared))
  return <Sign label={label} title={label} sign={sign}>
    <Meter share={open / all} />
    {closed.length > 0
      ? <span className="sign-list">{closed.map(({ slotId, archetypeId, cleared, thorns }) => <span key={slotId}><span>{tr(tierOf(archetypeOf(catalog, archetypeId), 1).name)}</span><span className="sr-only">{tr('Thorns: {gone} of {all} patches gone', { gone: cleared, all: thorns })}</span><Patches gone={cleared} all={thorns} /></span>)}</span>
      : <span>{tr('Everything here is open.')}</span>}
  </Sign>
}
