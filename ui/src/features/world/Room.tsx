import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { seedFrom } from '../../domain/world/noise'
import { darkness, sunHeight } from '../../domain/world/sun'
import type { ShopItemArchetype, VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import { itemIcon } from './art/icons'
import { thicket } from './art/thorns'
import { petalsOf } from './art/stage'
import { awningCloth, cat } from './art/wishes'
import { ROOM, room } from './art/rooms'
import { crispScale, PixelArt } from './PixelArt'
import { Portrait } from './Portrait'
import { archetypeOf } from './residents'

/** Somebody where they spend the day: the shop with its goods, the welcome center, the
 * café, or for a guest one of its tables. `wanted` is put down on the counter in front of them, and `children` is what they
 * are saying, written beside them. Whoever is stuck is seen through the thorns that are left, one
 * clump for every patch. Everything here is told in words nearby as well. */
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
  const { look } = village
  const tier = building?.tier ?? 1
  const role = npc.guest ? 'table' : building ? archetypeOf(catalog, building.archetypeId).role : 'plaza'
  const wishes = useMemo(() => Object.fromEntries(village.wishes.map(({ id, option }) => [id, option])), [village.wishes])
  const cloth = role === 'shop' ? awningCloth(wishes) : undefined
  const art = useMemo(() => room(role, {
    look: cloth ? { ...look, accents: [cloth, ...look.accents.slice(1)] } : look, seed: seedFrom(village.id) % 1000, night,
    goods: role === 'shop' ? catalog.templates.shop_items.filter(item => item.required_shop_tier <= tier && item.id !== wanted?.id).map(item => itemIcon(item.id, item.category)) : [],
  }), [role, look, village.id, night, catalog, tier, wanted?.id, cloth])
  const pet = useMemo(() => role === 'home' && wishes.cat ? cat(wishes.cat)?.art : undefined, [role, wishes.cat])
  const petals = useMemo(() => petalsOf(look), [look])
  const asked = useMemo(() => wanted && itemIcon(wanted.id, wanted.category), [wanted])
  return <div className="room" data-stuck={npc.free ? undefined : ''} style={{ '--room-unit': `${crispScale(2)}px` } as CSSProperties}>
    <div className="room-picture">
      <PixelArt art={art.back} />
      <Portrait look={npc.look} id={npc.id} speaking={speaking} cutOut />
      <PixelArt art={art.front} />
      {pet && <PixelArt art={pet} className="room-pet" />}
      {asked && <PixelArt key={wanted!.id} art={asked} className="room-wanted" />}
      {building && !npc.guest && <Thorns gone={building.tier > 0 ? building.thorns : building.cleared} all={building.thorns} petals={petals} />}
    </div>
    {children && <div className="room-said">{children}</div>}
  </div>
}

/** Where the clumps stand, in the picture's own pixels, across the part of it that always shows. They
 * go from the edge toward whoever is stuck, whose FACE looks out over the last of them. */
const FROM = 62
const ACROSS = 208
const FACE = 117
const PEEK = 30
/** How long one takes to flower and to sink away. */
const LETTING_GO_MS = 1600

function Thorns({ gone, all, petals }: { gone: number; all: number; petals: ReturnType<typeof petalsOf> }) {
  const clumps = useMemo(() => Array.from({ length: all }, (_, index) => {
    const middle = Math.round(FROM + ((index + 0.5) * ACROSS) / all)
    const variant = (index * 5 + 2) % 9
    const [bare, flowering] = [thicket('high', variant).art, thicket('high', variant, petals[index % petals.length]).art]
    const away = Math.abs(middle - FACE)
    return { away, bare, flowering, left: middle - (bare.width >> 1), top: ROOM.height - bare.height + 4 + (index % 2) * 5 + Math.round(Math.max(0, 1 - away / 56) * PEEK) }
  }).sort((one, other) => other.away - one.away), [all, petals])
  // What had let go before this was opened is simply not there any more.
  const [sunk, setSunk] = useState(gone)
  useEffect(() => {
    if (gone <= sunk) return
    const timer = setTimeout(() => setSunk(gone), LETTING_GO_MS)
    return () => clearTimeout(timer)
  }, [gone, sunk])
  return <>{clumps.slice(sunk).map(({ left, top, bare, flowering }, index) => {
    const going = index < gone - sunk
    return <PixelArt key={left} art={going ? flowering : bare} className={going ? 'room-thorn letting-go' : 'room-thorn'} style={{ '--thorn-left': left, '--thorn-top': top } as CSSProperties} />
  })}</>
}
