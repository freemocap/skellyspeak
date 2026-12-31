import type { ReactNode } from 'react'
import { InfoTip } from '../../components/controls/InfoTip'
import { useI18n } from '../../components/localization/i18n'
import type { BehavioralShapingPolicy, CurrencyLedgerEntry, VillageBuildingView, VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import { openPlaces } from '../../domain/world/economy'
import { Hearts, Meter, Patches } from './Counters'
import { Glyph } from './PixelArt'
import { archetypeOf, calledIn, tierOf } from './residents'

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
    <span>{tr('Reply understood {reply}, visit {visit}, presents too', { reply: points(reply), visit: points(visit) })}</span>
  </Sign>
}

/** One mark for every patch: a thorn where it still holds on, a flower where it has let go. The next one
 * hangs loose where a picked line has begun with it. */
const Hedge = ({ gone, all, loose }: { gone: number; all: number; loose: boolean }) => <span className="visit-hedge" aria-hidden="true">
  {Array.from({ length: all }, (_, index) => { const name = index < gone ? 'bloom' : 'thorn'; return <span key={index} data-mark={name} data-loose={(loose && index === gone) || undefined}><Glyph key={name} name={name} scale={1} /></span> })}
</span>

/** The thorns that let go when somebody understands the learner: around themselves for as long as
 * they are stuck, and then around others, as far as those do not wait for a talk of their own. In
 * numbers, or as a `hedge` of small marks. */
export function ThornsLeft({ village, npc, place: target, name, catalog, hedge = false }: { village: VillageView; npc: VillageNpcView; place?: VillageBuildingView; name: string; catalog: WorldCatalog; hedge?: boolean }) {
  const tr = useI18n()
  const place = target ?? village.buildings.find(({ slotId }) => slotId === npc.clears)
  if (!place) return null
  const gone = place.tier > 0 ? place.thorns : place.cleared
  const all = place.thorns
  const label = tr('Brambles: {gone} of {all} patches gone', { gone, all })
  return <Sign label={label} title={tr('Babel brambles around: {place}', { place: tr(tierOf(archetypeOf(catalog, place.archetypeId), 1).name) })} sign={hedge ? <Hedge gone={gone} all={all} loose={village.loosened > 0} /> : <Patches gone={gone} all={all} />}>
    <Towards share={gone / all}>{label}</Towards>
    <span>{tr('Each reply {name} understands clears one.', { name })}</span>
    {village.loosened > 0 && <span>{tr('The next one is loose: one more answer.')}</span>}
  </Sign>
}

/** What each entry in the account is called. */
export function useReasons(): (entry: CurrencyLedgerEntry) => string {
  const tr = useI18n()
  const kinds: Record<string, string> = {
    message: tr('Message'), lookup: tr('Looked something up'), inspection: tr('Looked into the AI'), practice: tr('Practice'), wish: tr('Decided something'), goodbye: tr('Said goodbye'), gift: tr('Gave a present'), served: tr('At the café'),
    firstMeeting: tr('New friend'), visitFinished: tr('Finished visit'), gymRound: tr('Gym'), gymBout: tr('Boxing'), gymEquipment: tr('For the gym'), cafeShift: tr('Café shift'), gardenRound: tr('Garden'), gardenFlower: tr('Picked a flower'), squareRound: tr('On the square'),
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
  const label = village.kind === 'village'
    ? tr('{open} of {all} places open', { open, all })
    : tr('{open} of {all} freed', { open, all })
  const closed = village.buildings.filter(({ tier }) => tier < 1).sort((one, other) => one.thorns - one.cleared - (other.thorns - other.cleared))
  const rowLabel = (slotId: string, archetypeId: string) => {
    if (village.kind !== 'village') {
      const person = village.npcs.find(npc => npc.slotId === slotId)
      if (person) return calledIn(village.languageId, person, tr.locale)
    }
    return tr(tierOf(archetypeOf(catalog, archetypeId), 1).name)
  }
  return <Sign label={label} title={label} sign={sign}>
    <Meter share={open / all} />
    {closed.length > 0
      ? <span className="sign-list">{closed.map(({ slotId, archetypeId, cleared, thorns }) => <span key={slotId}><span>{rowLabel(slotId, archetypeId)}</span><span className="sr-only">{tr('Brambles: {gone} of {all} patches gone', { gone: cleared, all: thorns })}</span><Patches gone={cleared} all={thorns} /></span>)}</span>
      : <span>{tr('Everything here is open.')}</span>}
  </Sign>
}
