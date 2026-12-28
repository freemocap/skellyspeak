import { cellAt, GW, GH, unpackGlobe, type Globe } from '../../../domain/world/globe-grid'
import { KM } from '../../../domain/world/land'
import type { OverlandSnapshot, WorldPlace, WorldRegion } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import type { CityLook } from '../art/cityscape'
import { FAMOUS } from '../art/famous'
import { localLooks } from './local'
import { bytesInPicture } from './marks'
import { moveApart } from './apart'
import { OverlandWorld, citySize, type OverlandPlace } from './state'

const LAND_NAMES = [
  'sea',
  'ice',
  'tundra',
  'taiga',
  'temperate',
  'steppe',
  'desert',
  'savanna',
  'jungle',
  'rock',
  'snowcap',
] as const

const DAY_MS = 86_400_000

export interface LoadedOverlandGlobe {
  globe: Globe
  /** Where every coast and river runs, as it lies in its file, for whoever paints the map. */
  outlines: Uint8Array
}

let cachedGlobe: Promise<LoadedOverlandGlobe> | null = null

/** Loads the Earth that comes with the app, once. `ui/tools/survey-earth.ts` makes both of its files. */
export function loadOverlandGlobe(): Promise<LoadedOverlandGlobe> {
  if (!cachedGlobe) {
    cachedGlobe = Promise.all([bytesInPicture('/world/land.png'), bytesInPicture('/world/outlines.png')]).then(([land, picture]) => {
      const outlines = picture.slice(4, 4 + new DataView(picture.buffer).getUint32(0))
      const globe = unpackGlobe(land)
      countsFor('globe data', () => globe.ground.byteLength + globe.relief.byteLength + globe.offshore.byteLength + globe.river.byteLength + outlines.byteLength)
      return { globe, outlines }
    }).catch(err => {
      cachedGlobe = null
      throw err
    })
  }
  return cachedGlobe
}

/** Reads the local biome, elevation, river size, and nearby sea direction from the globe grid. */
export function overlandLandHint(
  globe: Globe,
  lat: number,
  lon: number,
): {
  land: string | null
  coastal: boolean
  high: number
  seaDx: number | null
  seaDy: number | null
  seaNear: number | null
  river: number
} {
  const idx = cellAt(lat, lon)
  const ground = globe.ground?.[idx] ?? 0
  const land = ground > 0 && ground < LAND_NAMES.length ? LAND_NAMES[ground] : null
  const high = Math.max(0, Math.min(1, (globe.relief?.[idx] ?? 0) / 255))
  const river = globe.river?.[idx] ?? 0
  const row = Math.floor(idx / GW)
  const col = idx % GW
  let coastal = ground === 0
  let sumX = 0
  let sumY = 0
  let seaHits = 0
  let nearest = 99
  if (globe.ground) {
    for (let dr = -3; dr <= 3; dr += 1) {
      const nr = row + dr
      if (nr < 0 || nr >= GH) continue
      for (let dc = -3; dc <= 3; dc += 1) {
        const nc = (col + dc + GW) % GW
        if (globe.ground[nr * GW + nc] === 0) {
          const dist = Math.hypot(dc, dr)
          if (dist <= 2.5) coastal = true
          if (dist > 0) {
            sumX += dc / dist
            sumY += dr / dist
            seaHits += 1
            if (dist < nearest) nearest = dist
          }
        }
      }
    }
  }
  let seaDx: number | null = null
  let seaDy: number | null = null
  let seaNear: number | null = null
  if (seaHits > 0 && (Math.abs(sumX) > 0.01 || Math.abs(sumY) > 0.01)) {
    const len = Math.hypot(sumX, sumY)
    seaDx = sumX / len
    seaDy = sumY / len
    seaNear = Math.min(1, nearest / 3)
  }
  return { land, coastal, high, seaDx, seaDy, seaNear, river }
}

function dayIndex(iso: string | null | undefined, originMs: number): number {
  if (!iso) return 1
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return 1
  return Math.max(1, Math.floor((ms - originMs) / DAY_MS) + 1)
}

/** The whole world: everywhere there is somebody to talk with, and what the learner has made of it so far.
 * When `previousReach` is supplied (on return from a village or wilderness camp), any spot whose
 * cleared reach grew starts at its previous radius and flares its ring so the player sees the
 * glowing border push outward. */
export function projectOverlandWorld(
  everywhere: readonly WorldPlace[],
  regions: readonly WorldRegion[],
  snapshot: OverlandSnapshot,
  now = new Date(),
  previousReach?: ReadonlyMap<string, number> | null,
): OverlandWorld {
  const cities = new Map(everywhere.filter(({ kind }) => kind === 'city').map(({ id, own }, nth) => [id, { own, nth }]))
  const people = new Map(everywhere.map(place => [place.id, place.people])), capitals = new Set(everywhere.filter(({ capital }) => capital).map(({ id }) => id))
  const looksAt = localLooks(regions), lookAt = ({ id, lat, lon }: { id: string; lat: number; lon: number }): CityLook => ({ ...looksAt({ lat, lon }), famous: FAMOUS[id] })
  const known = new Set(snapshot.places.map(({ id }) => id))
  const places: OverlandPlace[] = snapshot.places.map(p => ({
    id: p.id,
    name: p.name,
    own: cities.get(p.id)?.own,
    city: cities.get(p.id)?.nth,
    people: people.get(p.id),
    capital: capitals.has(p.id),
    look: lookAt(p),
    lat: p.lat,
    lon: p.lon,
    village: p.kind === 'village',
    icon: p.icon,
    known: p.knownFor,
    who: p.who,
    gives: p.gives,
    tale: p.tale ?? undefined,
    landing: p.landing,
  }))
  for (const { id, name, own, lat, lon, kind, icon, knownFor, who, landing } of everywhere) if (!known.has(id)) {
    places.push({ id, name, own, lat, lon, village: kind !== 'sight', city: cities.get(id)?.nth, people: people.get(id), capital: capitals.has(id), look: lookAt({ id, lat, lon }), icon, known: knownFor, who, gives: '', landing })
  }
  // The learner's own places stay exactly where they are, and everything else makes room by how much it matters.
  const own = new Set(snapshot.places.filter(({ free, reachKm, kind }) => free || reachKm > 0 || kind === 'flag').map(({ id }) => id))
  const order = places.map((place, nth) => ({ nth, place, size: place.icon ? 1 as const : citySize(place) }))
    .sort((a, b) => Number(own.has(b.place.id)) - Number(own.has(a.place.id)) || (b.place.people ?? 0) + (b.place.landing ? 900 : 0) - (a.place.people ?? 0) - (a.place.landing ? 900 : 0) || Number(b.place.name !== '') - Number(a.place.name !== '') || a.nth - b.nth)
  moveApart(order.map(({ place: { lat, lon }, size }) => ({ lat, lon, size }))).forEach(({ lat, lon, size }, nth) => {
    const { place } = order[nth]
    const moved = !own.has(place.id) && (lat !== place.lat || lon !== place.lon)
    Object.assign(place, moved ? { lat, lon, drawn: size, truly: { lat: place.lat, lon: place.lon } } : { drawn: size })
  })
  const world = new OverlandWorld(places)
  world.pace = snapshot.paceDays

  // Compute day origin from the oldest timestamp in the snapshot so relative day numbers stay small and meaningful.
  let originMs = now.getTime()
  for (const ring of snapshot.rings) {
    if (ring.lastTalkedAt) {
      const ms = Date.parse(ring.lastTalkedAt)
      if (Number.isFinite(ms) && ms < originMs) originMs = ms
    }
  }
  for (const p of snapshot.places) {
    for (const stamp of [p.lostAt, p.told?.createdAt]) {
      if (stamp) {
        const ms = Date.parse(stamp)
        if (Number.isFinite(ms) && ms < originMs) originMs = ms
      }
    }
  }
  world.day = Math.max(1, Math.floor((now.getTime() - originMs) / DAY_MS) + 1)

  const ringTalked = new Map<string, number>()
  for (const ring of snapshot.rings) {
    const talked = dayIndex(ring.lastTalkedAt, originMs)
    for (const memberId of ring.members) {
      ringTalked.set(memberId, talked)
    }
  }

  const grew = new Set<string>()
  for (const p of snapshot.places) {
    const spot = world.get(p.id)
    if (!spot) continue
    spot.free = p.free
    spot.seen = p.status === 'caught'
    spot.heart = p.heart
    spot.order = p.order
    const goalTiles = p.reachKm / KM
    spot.goal = goalTiles
    if (previousReach) {
      const prevTiles = (previousReach.get(p.id) ?? 0) / KM
      if (goalTiles > prevTiles + 0.05) {
        spot.r = prevTiles
        grew.add(p.id)
      } else {
        spot.r = goalTiles
      }
    } else {
      spot.r = goalTiles
    }
    spot.done = p.done
    if (p.kind === 'flag') {
      spot.camp = 1
      spot.cast = Array.from({ length: Math.max(1, p.castTotal) }, (_, i) => String(i))
    }
    spot.talked = ringTalked.get(p.id) ?? world.day
    spot.lost = p.lostAt ? dayIndex(p.lostAt, originMs) : null
    if (p.told) {
      spot.told = {
        by: p.told.by,
        where: p.told.whereName,
        said: p.told.said,
        day: dayIndex(p.told.createdAt, originMs),
        lat: p.told.fromLat,
        lon: p.told.fromLon,
      }
    }
  }

  world.settle()
  for (const ring of world.rings) {
    ring.flare = ring.members.some(m => grew.has(m.place.id)) ? 1 : 0
  }
  return world
}
