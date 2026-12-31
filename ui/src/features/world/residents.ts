import type { useI18n } from '../../components/localization/i18n'
import { translatedScene } from '../../domain/localization'
import { talkIn } from '../../domain/world/talk'
import type { BuildingTier,LocationArchetype,ShopItemArchetype,VillageBuildingView,VillageNpcView,VillageView,WorldCatalog,WorldRegion } from '../../generated/contracts'

/** Who and what belongs to each part of a village, read from the bundled content. */

export const archetypeOf = (catalog: WorldCatalog, id: string): LocationArchetype => {
  const archetype = catalog.templates.location_archetypes.find(entry => entry.id === id)
  if (!archetype) throw new Error(`Unknown kind of place: ${id}`)
  return archetype
}

/** The tier a building has reached, or the first one for an empty plot. */
export const tierOf = (archetype: LocationArchetype, tier: number): BuildingTier => archetype.tiers[Math.max(0, tier - 1)]

export const keeperOf = (village: VillageView): VillageNpcView | undefined => village.npcs.find(npc => npc.role === 'shopkeeper')

/** Whoever lives in a village. Its people include whoever is a guest there for the day. */
export const villagersOf = (village: VillageView): VillageNpcView[] => village.npcs.filter(npc => !npc.guest)

/** Where a guest is at home, as long as that place is bundled. */
export const homeOfGuest = (catalog: WorldCatalog, { guest }: Pick<VillageNpcView, 'guest'>): WorldRegion | undefined =>
  guest ? catalog.regions.regions.find(({ id }) => id === guest.regionId) : undefined

/** What a sentence of the interface calls somebody: their name as its reader can say it.
 * Only a reader of the language it is in is sure to know those letters, and the name of a guest is in another one. */
export const calledIn = (languageId: string, npc: Pick<VillageNpcView, 'displayName' | 'romanizedName'> & Partial<Pick<VillageNpcView, 'guest'>>, locale: string): string =>
  languageId === locale && !npc.guest ? npc.displayName : npc.romanizedName ?? npc.displayName

export const occupationOf = (catalog: WorldCatalog, npc: Pick<VillageNpcView, 'templateNpcId'>): string =>
  catalog.templates.villagers.find(entry => entry.id === npc.templateNpcId)?.occupation ?? ''

/** Short, localized role name for a villager on outer tags and board cards. */
export function roleLabel(role: string, tr: ReturnType<typeof useI18n>): string | null {
  switch (role) {
    case 'guide': return tr('Guide')
    case 'shopkeeper': return tr('Shopkeeper')
    case 'greeter-neighbor':
    case 'greeter_neighbor': return tr('Square keeper')
    case 'home-neighbor':
    case 'home_neighbor': return tr('Neighbor')
    case 'barista': return tr('Barista')
    case 'artisan': return tr('Artisan')
    case 'gardener': return tr('Gardener')
    case 'guest': return tr('Café guest')
    default: return null
  }
}


/** One of these regions that speaks a language: in this variety if any does. */
export function whereSpoken(regions: WorldRegion[], languageId: string, varietyId: string): WorldRegion | undefined {
  const speaking = regions.filter(region => region.default_language === languageId)
  return speaking.find(region => region.default_variety === varietyId) ?? speaking[0]
}

/** Whose residents live in a village that speaks this language, as Rust picks them:
 * the region's own when it is their language, otherwise a region's where it is. */
export function homeOf(catalog: WorldCatalog, regionId: string, languageId: string, varietyId: string): WorldRegion | undefined {
  const { regions } = catalog.regions
  return regions.find(region => region.id === regionId && region.default_language === languageId) ?? whereSpoken(regions, languageId, varietyId)
}

/** Whoever is still behind the thorns. */
export const stuckIn = (village: VillageView): VillageNpcView[] => village.npcs.filter(npc => !npc.free)

/** The place somebody belongs to. */
export const placeOf = (village: VillageView, npc: Pick<VillageNpcView, 'slotId'>): VillageBuildingView | undefined => village.buildings.find(({ slotId }) => slotId === npc.slotId)

/** What is going on with somebody, in the words of the interface: `inside` their place, or in front
 * of it. */
export const goingOn = (village: VillageView, npc: VillageNpcView, tr: ReturnType<typeof useI18n>, inside = false): string =>
  translatedScene(tr.locale, talkIn(npc, inside).scene, { name: calledIn(village.languageId, npc, tr.locale) })

/** What a shop of exactly this tier adds to the shelves. */
export const stockAdded = (catalog: WorldCatalog, tier: number): ShopItemArchetype[] => catalog.templates.shop_items.filter(item => item.required_shop_tier === tier)
