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

/** Reads the local biome name and whether the cell borders sea on the globe grid. */
export function overlandLandHint(
  globe: Globe,
  lat: number,
  lon: number,
): { land: string | null; coastal: boolean } {
  const idx = cellAt(lat, lon)
  const ground = globe.ground[idx] ?? 0
  const land = ground > 0 && ground < LAND_NAMES.length ? LAND_NAMES[ground] : null
  const row = Math.floor(idx / GW)
  const col = idx % GW
  let coastal = ground === 0
  if (!coastal) {
    for (let dr = -2; dr <= 2 && !coastal; dr += 1) {
      const nr = row + dr
      if (nr < 0 || nr >= GH) continue
      for (let dc = -2; dc <= 2; dc += 1) {
        const nc = (col + dc + GW) % GW
        if (globe.ground[nr * GW + nc] === 0) {
          coastal = true
          break
        }
      }
    }
  }
  return { land, coastal }
}

function dayIndex(iso: string | null | undefined, originMs: number): number {
  if (!iso) return 1
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return 1
  return Math.max(1, Math.floor((ms - originMs) / DAY_MS) + 1)
}

/** Projects Rust's authoritative `OverlandSnapshot` into an `OverlandWorld` for rendering. */
export function projectOverlandWorld(snapshot: OverlandSnapshot, now = new Date()): OverlandWorld {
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

  for (const p of snapshot.places) {
    const spot = world.get(p.id)
    if (!spot) continue
    spot.free = p.free
    spot.seen = p.status === 'caught'
    spot.heart = p.heart
    spot.order = p.order
    spot.goal = p.reachKm / KM
    spot.r = p.reachKm / KM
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
  for (const ring of world.rings) ring.flare = 0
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
    pushToward: tr('Push toward it'),
    whoToldMe: tr('Who told me?'),
    comeDownThere: tr('Come down there'),
    comeDownHere: tr('Come down here'),
    goIn: tr('Go in'),
    goInAndPush: tr('Go in and push farther'),
    askAround: tr('Ask what is around here'),
    shortcutClear: tr('Go in'),
    walkThere: tr('Walk there'),
    flyThere: tr('Fly there'),
    somethingOutThere: tr('Something is out there'),
    fallenFlag: tr('A flag that fell'),
    lostOnDay: day => tr('You were here. The brambles took it back on day {day}.', { day }),
    toldYou: (by, where, day, km, way) => (
      where
        ? tr('{by} told you about this at {where}, on day {day}. That is {km} km {way} of it.', { by, where, day, km, way: dir(way) })
        : tr('{by} told you about this, on day {day}. That is {km} km {way} of it.', { by, day, km, way: dir(way) })
    ),
    lightShort: km => tr('The light is {km} km short of it.', { km }),
    otherSideOfWorld: tr('It is on another side of the world.'),
    flagStatus: (done, total) => tr('You planted this flag. {done} of {total} people out here can be understood.', { done, total }),
    metHereFirst: known => tr('Met here first: {known}.', { known }),
    holdsLandKm: km => tr('It holds the land for {km} km around it.', { km }),
    knownForVillage: known => tr('Known for {known}.', { known }),
    knownForSight: known => `${cap(known)}.`,
    herePerson: who => tr('Here: {who}.', { who }),
    yoursNow: gives => tr('Yours now: {gives}.', { gives }),
    caughtInBrambles: who => tr('Caught in the brambles: {who}.', { who }),
    bramblesHaveIt: tr('The brambles have it. Somebody in there is calling.'),
    namelessVillage: tr('A village'),
    namelessSight: tr('A sight'),
  }
}
