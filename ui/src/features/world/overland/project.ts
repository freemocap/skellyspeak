import type { useI18n } from '../../../components/localization/i18n'
import { cellAt, GW, GH, type Globe } from '../../../domain/world/globe-grid'
import { KM } from '../../../domain/world/land'
import type { OverlandSnapshot } from '../../../generated/contracts'
import { loadGlobeImage } from './marks'
import type { OverlandLabels } from './PlaceCard'
import { OverlandWorld, type OverlandPlace } from './state'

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
  packed: Uint8Array
}

let cachedGlobe: Promise<LoadedOverlandGlobe> | null = null

/** Loads and caches the bundled `land.png` globe height/biome image. */
export function loadOverlandGlobe(): Promise<LoadedOverlandGlobe> {
  if (!cachedGlobe) {
    cachedGlobe = loadGlobeImage('/world/land.png').catch(err => {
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

/** Projects Rust's authoritative `OverlandSnapshot` into an `OverlandWorld` for rendering.
 * When `previousReach` is supplied (on return from a village or wilderness camp), any spot whose
 * cleared reach grew starts at its previous radius and flares its ring so the player sees the
 * glowing border push outward. */
export function projectOverlandWorld(
  snapshot: OverlandSnapshot,
  now = new Date(),
  previousReach?: ReadonlyMap<string, number> | null,
): OverlandWorld {
  const places: OverlandPlace[] = snapshot.places.map(p => ({
    id: p.id,
    name: p.name,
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
    spot.overrideGoal = goalTiles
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

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)

/** Localized UI labels for `OverlandScene` and `PlaceCard` across all 8 interface locales. */
export function overlandLabels(tr: ReturnType<typeof useI18n>): OverlandLabels {
  const dir = (way: string) => {
    switch (way) {
      case 'north': return tr('north')
      case 'south': return tr('south')
      case 'east': return tr('east')
      case 'west': return tr('west')
      case 'northeast': return tr('northeast')
      case 'northwest': return tr('northwest')
      case 'southeast': return tr('southeast')
      case 'southwest': return tr('southwest')
      default: return tr('nearby')
    }
  }
  return {
    closer: tr('Closer'),
    farther: tr('Farther'),
    wholeGlobe: tr('The whole globe'),
    backToHero: tr('Back to Skelly'),
    close: tr('Close'),
    spokenHere: tr('Spoken here:'),
    lightUpTongue: language => tr('Light up everywhere people speak {language}', { language }),
    litUpTongue: language => tr('Lit up: everywhere people speak {language}.', { language }),
    pushToward: tr('Camp closer'),
    whoToldMe: tr('Show who mentioned it'),
    comeDownThere: tr('Go there'),
    comeDownHere: tr('Start here'),
    goIn: tr('Go in'),
    goInAndPush: tr('Enter camp'),
    askAround: tr('Ask about nearby places'),
    shortcutClear: tr('Go in'),
    walkThere: tr('Walk there'),
    flyThere: tr('Fly there'),
    somethingOutThere: tr('Unexplored place'),
    fallenFlag: tr('Overgrown camp'),
    lostOnDay: day => tr('The brambles grew back here on day {day}.', { day }),
    toldYou: (by, where, _day, km, way) => (
      where
        ? tr('{by} in {where} mentioned this place ({km} km {way}).', { by, where, km, way: dir(way) })
        : tr('{by} mentioned this place ({km} km {way}).', { by, km, way: dir(way) })
    ),
    lightShort: km => tr('Brambles still cover the last {km} km. Set up a camp closer to reach it.', { km }),
    otherSideOfWorld: tr('It is on another side of the world.'),
    flagStatus: (done, total) => tr('{done} of {total} travelers freed from the brambles.', { done, total }),
    holdsLandKm: km => tr('Clears brambles for {km} km around this camp.', { km }),
    knownForVillage: known => tr('Known for {known}.', { known }),
    knownForSight: known => `${cap(known)}.`,
    herePerson: who => tr('You can meet {who}.', { who }),
    yoursNow: gives => tr('Unlocked here: {gives}.', { gives }),
    caughtInBrambles: who => tr('Trapped in Babel brambles: {who}.', { who }),
    bramblesHaveIt: tr('Covered in Babel brambles. Talk to people here to clear them.'),
    namelessCamp: tr('Wilderness camp'),
    namelessVillage: tr('A village'),
    namelessSight: tr('A sight'),
  }
}
