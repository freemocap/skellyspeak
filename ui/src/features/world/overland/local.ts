import { v3, type At } from '../../../domain/world/land'
import type { WorldRegion } from '../../../generated/contracts'
import { PLAIN, type CityLook, type Monument } from '../art/cityscape'

/** How people build at a place: as they do in the nearest part of the world that has been written about. */

const MONUMENTS: Readonly<Record<string, Monument>> = {
  'levant-hills': 'minaret', 'maghreb-oasis': 'minaret', 'cappadocia-terrace': 'minaret', 'provence-village': 'mill', 'quebec-harbor': 'spire', 'bavaria-alpine': 'spire', 'cotswolds-green': 'spire',
  'galway-bay': 'spire', 'tuscany-hills': 'domes', 'aegean-island': 'domes', 'kyoto-lanes': 'pagoda', 'busan-cove': 'pagoda', 'sichuan-tea-hills': 'pagoda', 'hong-kong-harbor': 'pagoda', 'hoi-an-lanterns': 'pagoda',
  'jaipur-bazaar': 'gate', 'kerala-backwaters': 'gate', 'bali-terraces': 'meru', 'chiang-mai-old-town': 'stupa', 'carpathian-meadow': 'onions', 'volga-town': 'onions', 'new-england-harbor': 'watertower',
}

export function localLooks(regions: readonly WorldRegion[]): (at: At) => CityLook {
  const looks = regions.map(({ id, look, coordinates: { lat, lon } }) => ({ way: v3(lat, lon), look: { build: look, monument: MONUMENTS[id] ?? 'belltower' } satisfies CityLook }))
  return ({ lat, lon }) => {
    // The nearest one lies most nearly in the same direction. Thousands of places ask for it whenever the map opens.
    const [x, y, z] = v3(lat, lon)
    let best: CityLook = PLAIN, most = -Infinity
    for (const { way, look } of looks) { const near = way[0] * x + way[1] * y + way[2] * z; if (near > most) { most = near; best = look } }
    return best
  }
}
