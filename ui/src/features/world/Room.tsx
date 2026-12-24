import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { seedFrom } from '../../domain/world/noise'
import { darkness, sunHeight } from '../../domain/world/sun'
import type { ShopItemArchetype, VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import { itemIcon } from './art/icons'
import { room } from './art/rooms'
import { crispScale, PixelArt } from './PixelArt'
import { Portrait } from './Portrait'
import { archetypeOf, regionOf } from './residents'

/** Somebody where they spend the day: the shop with its goods, the welcome center, the
 * café. `wanted` is put down on the counter in front of them, and `children` is what they
 * are saying, written beside them. Everything here is told in words nearby as well. */
export function Room({ catalog, village, npc, now, speaking = false, wanted, children }: {
  catalog: WorldCatalog
  village: VillageView
  npc: VillageNpcView
  now: Date
  speaking?: boolean
  wanted?: ShopItemArchetype
  children?: ReactNode
}) {
  const building = village.buildings.find(entry => entry.slotId === npc.slotId)
  const night = darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6
  const region = regionOf(catalog, village)
  const tier = building?.tier ?? 1
  const role = building ? archetypeOf(catalog, building.archetypeId).role : 'plaza'
  const art = useMemo(() => room(role, {
    look: region.look, seed: seedFrom(village.id) % 1000, night,
    goods: role === 'shop' ? catalog.templates.shop_items.filter(item => item.required_shop_tier <= tier && item.id !== wanted?.id).map(item => itemIcon(item.id, item.category)) : [],
  }), [role, region, village.id, night, catalog, tier, wanted?.id])
  const asked = useMemo(() => wanted && itemIcon(wanted.id, wanted.category), [wanted])
  return <div className="room" style={{ '--room-unit': `${crispScale(2)}px` } as CSSProperties}>
    <div className="room-picture">
      <PixelArt art={art.back} />
      <Portrait look={npc.look} id={npc.id} speaking={speaking} cutOut />
      <PixelArt art={art.front} />
      {asked && <PixelArt key={wanted!.id} art={asked} className="room-wanted" />}
    </div>
    {children && <div className="room-said">{children}</div>}
  </div>
}
