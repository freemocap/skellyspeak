/** Every room of every open region with whoever is found there, by day and by night. */
import { createRoot } from 'react-dom/client'
import { room, ROOM, SEAT, SPOT } from '../src/features/world/art/rooms'
import { itemIcon } from '../src/features/world/art/icons'
import { portrait } from '../src/features/world/art/portraits'
import { sprite, stamp } from '../src/features/world/art/pixels'
import { PixelArt } from '../src/features/world/PixelArt'
import type { LocationRole } from '../src/generated/contracts'
import { worldCatalog } from '../tests/fixtures/world'

const { regions, templates } = worldCatalog
const PEOPLE: [LocationRole, string][] = [['welcome', 'guide'], ['shop', 'shopkeeper'], ['plaza', 'greeter-neighbor'], ['home', 'home-neighbor'], ['cafe', 'barista'], ['workshop', 'artisan'], ['garden', 'gardener']]
const goods = templates.shop_items.slice(0, 4).map(item => itemIcon(item.id, item.category))
const query = new URLSearchParams(location.search)
const places = (query.get('regions') ?? regions.regions.filter(region => regions.open_languages.includes(region.default_language)).map(region => region.id).join(',')).split(',')
const scale = Number(query.get('scale') ?? 2)

const whole = (id: string, role: LocationRole, villager: string, night: boolean) => {
  const region = regions.regions.find(entry => entry.id === id)!
  const art = room(role, { look: region.look, seed: 7, night, goods })
  const picture = sprite(ROOM.width, ROOM.height)
  stamp(picture, art.back, 0, 0)
  stamp(picture, portrait(region.residents.find(person => person.villager === villager)!.look, { mouth: 'closed', blink: false }, 5, true), SEAT, 0)
  stamp(picture, art.front, 0, 0)
  if (role === 'shop') stamp(picture, goods[0], SPOT.x, SPOT.y)
  return picture
}
createRoot(document.getElementById('root')!).render(<div style={{ display: 'grid', gridTemplateColumns: `repeat(${places.length}, max-content)`, gap: 10, padding: 10, background: '#223' }}>
  {PEOPLE.flatMap(([role, villager]) => places.map(id => <PixelArt key={`${role}${id}`} art={whole(id, role, villager, query.has('night'))} scale={scale} />))}
</div>)
Object.assign(window, { ready: true })
