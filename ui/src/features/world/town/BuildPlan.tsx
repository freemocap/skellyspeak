import { useMemo } from 'react'
import { nextUpgrade } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { Coins, Meter } from '../Counters'
import { PlotPicture } from './PlotPicture'
import { archetypeOf, stockAdded } from '../residents'
import { more } from '../town-range'
import { drawVillage, sceneryPlan } from './studio'

/** The next step for one place that is open: a picture of the result, what it brings, and its
 * price. Everything promised here is read from what the village will really do. */
export function BuildPlan({ building, village, catalog, now, coins, busy, onBuild }: {
  building: VillageBuildingView
  village: VillageView
  catalog: WorldCatalog
  now: Date
  coins: number
  busy: boolean
  onBuild: () => void
}) {
  const tr = useI18n()
  const { slotId } = building
  const archetype = archetypeOf(catalog, building.archetypeId)
  const upgrade = nextUpgrade(building, archetype)
  const wanted = upgrade?.tier.tier ?? null
  const picture = useMemo(
    () => wanted === null ? null : drawVillage(sceneryPlan(village, catalog, now, null, { slotId, tier: wanted })),
    // Only a change to what stands here changes the picture; the minute hand does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [village.id, village.buildings, catalog, slotId, wanted],
  )
  if (!upgrade || !picture) return <p className="world-note">{tr('Nothing left to build here.')}</p>
  const name = tr(upgrade.tier.name)
  const goods = archetype.role === 'shop' ? stockAdded(catalog, upgrade.tier.tier) : []
  const short = Math.max(0, upgrade.cost - coins)
  const list = (items: string[]) => new Intl.ListFormat(tr.browserLocale, { type: 'conjunction' }).format(items)
  return <article className="build-plan">
    <PlotPicture scenery={picture} slotId={slotId} label={tr('How the {place} will look', { place: name })} />
    <h3 className="world-heading">{name}</h3>
    {goods.length > 0 && <p className="world-note">{tr('New on the shelves: {items}', { items: list(goods.map(item => tr(item.label))) })}</p>}
    <p className="world-note">{tr('Range {share}', { share: more(tr, catalog.behavioralShaping.town_range.improvement) })}</p>
    <button type="button" className="world-button primary" disabled={busy || short > 0} onClick={onBuild}>{tr('Build')}<Coins amount={upgrade.cost} /></button>
    {short > 0 && <div className="build-short"><Meter share={coins / upgrade.cost} /><span className="world-note">{tr('{count} more coins', { count: short })}</span></div>}
  </article>
}
