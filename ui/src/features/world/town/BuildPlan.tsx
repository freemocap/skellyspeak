import { useMemo } from 'react'
import { nextUpgrade } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { Coins, Meter } from '../Counters'
import { Glyph } from '../PixelArt'
import { PlotPicture } from './PlotPicture'
import { archetypeOf, calledIn, newcomer, stockAdded } from '../residents'
import { drawVillage, sceneryPlan } from './studio'

/** The next improvement to one place: a picture of the result, what it brings, and
 * its price. Everything it promises is read from what the village will really do. */
export function BuildPlan({ building, village, catalog, now, coins, discount, busy, onBuild }: {
  building: VillageBuildingView
  village: VillageView
  catalog: WorldCatalog
  now: Date
  coins: number
  discount: number
  busy: boolean
  onBuild: () => void
}) {
  const tr = useI18n()
  const { slotId, tier } = building
  const archetype = archetypeOf(catalog, building.archetypeId)
  const upgrade = nextUpgrade(building, archetype, village.townLevel, discount)
  const wanted = upgrade?.tier.tier ?? null
  const picture = useMemo(
    () => wanted === null ? null : drawVillage(sceneryPlan(village, catalog, now, { slotId, tier: wanted })),
    // Only a change to what stands here changes the picture; the minute hand does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [village.id, village.buildings, catalog, slotId, wanted],
  )
  if (!upgrade || !picture) return <p className="world-note">{tr('Nothing left to build here.')}</p>
  const name = tr(upgrade.tier.name)
  const mover = tier === 0 ? newcomer(catalog, village, slotId) : undefined
  const goods = archetype.role === 'shop' ? stockAdded(catalog, upgrade.tier.tier) : []
  const short = Math.max(0, upgrade.cost - coins)
  return <article className="build-plan">
    <PlotPicture scenery={picture} slotId={slotId} label={tr('How the {place} will look', { place: name })} />
    <h3 className="world-heading">{name}</h3>
    {mover && <p className="world-note">{tr('{name} moves in when it is built.', { name: calledIn(village.languageId, { displayName: mover.name, romanizedName: mover.romanized_name }, tr.locale) })}</p>}
    {goods.length > 0 && <p className="world-note">{tr('New on the shelves: {items}', { items: new Intl.ListFormat(tr.browserLocale, { type: 'conjunction' }).format(goods.map(item => tr(item.label))) })}</p>}
    {upgrade.needsLevel !== null
      ? <p className="build-locked"><Glyph name="lock" />{tr('Opens at village level {level}', { level: upgrade.needsLevel })}</p>
      : <>
          <button type="button" className="world-button primary" disabled={busy || short > 0} onClick={onBuild}>{tr('Build')}<Coins amount={upgrade.cost} was={upgrade.cost + upgrade.saved} /></button>
          {short > 0 && <div className="build-short"><Meter share={coins / upgrade.cost} /><span className="world-note">{tr('{count} more coins', { count: short })}</span></div>}
        </>}
  </article>
}
