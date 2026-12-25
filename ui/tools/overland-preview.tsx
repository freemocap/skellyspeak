/** Standalone review surface for the real overland world view (`OverlandScene`).
 *
 * Uses the checked-in `ui/public/world/land.png`, `content/world/places.yaml`,
 * `content/world/places-by-chance.yaml`, and `content/world/tongues.yaml`, with an
 * in-memory sample save so everything can be played side-by-side against `ring-sketch.html`.
 *
 * Query flags:
 *   ?start=copan     Starting village id (default: copan)
 *   ?fast            Skip the intro pause before zooming into Central America
 *   ?bare            Hide all HUD panels
 *   ?still           Reduced motion (no ambient drift/sparkles)
 *   ?at=lat,lon,s    Start directly at exact camera coordinates and scale
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { parse as parseYaml } from 'yaml'
import placesRaw from '../../content/world/places.yaml?raw'
import chanceRaw from '../../content/world/places-by-chance.yaml?raw'
import { cellAt, type Globe } from '../src/domain/world/globe-grid'
import { DEG, KM, RAD, kmTo, turned, type At } from '../src/domain/world/land'
import { hash2, seedFrom } from '../src/domain/world/noise'
import { heardAt } from '../src/domain/world/tongues'
import OverlandScene from '../src/features/world/overland/OverlandScene'
import type { OverlandLabels } from '../src/features/world/overland/PlaceCard'
import type { Camera } from '../src/features/world/overland/camera'
import type { OverlandEngine } from '../src/features/world/overland/engine'
import { loadGlobeImage } from '../src/features/world/overland/marks'
import {
  OverlandWorld,
  namelessLabel,
  toward,
  type OverlandPlace,
  type OverlandSpot,
} from '../src/features/world/overland/state'
import './overland-preview.css'

interface WrittenDoc {
  places: {
    id: string
    name: string
    kind: 'village' | 'sight'
    lat: number
    lon: number
    known_for: string
    icon: string | null
    landing?: boolean
    who?: string
    gives?: string
    tale?: string
  }[]
}

interface ChanceDoc {
  places: {
    id: string
    lat: number
    lon: number
    land: string
    icon: string | null
  }[]
}

const query = new URLSearchParams(location.search)

function loadAllPlaces(): OverlandPlace[] {
  const written = parseYaml(placesRaw) as WrittenDoc
  const chance = parseYaml(chanceRaw) as ChanceDoc
  return [
    ...written.places.map(p => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      village: p.kind === 'village',
      icon: p.icon,
      known: p.known_for,
      who: p.who ?? '',
      gives: p.gives ?? '',
      tale: p.tale,
      landing: Boolean(p.landing),
    })),
    ...chance.places.map(p => ({
      id: p.id,
      name: '',
      lat: p.lat,
      lon: p.lon,
      village: p.icon === null,
      icon: p.icon,
      known: '',
      who: '',
      gives: '',
      landing: false,
    })),
  ]
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)
const small = (t: string) => (t ? t[0].toLowerCase() + t.slice(1) : t)

const PREVIEW_LABELS: OverlandLabels = {
  closer: 'Closer',
  farther: 'Farther',
  wholeGlobe: 'The whole globe',
  backToHero: 'Back to Skelly',
  close: 'Close',
  spokenHere: 'Spoken here:',
  lightUpTongue: name => `Light up everywhere people speak ${name}`,
  litUpTongue: name => `Lit up: everywhere people speak ${name}.`,
  pushToward: 'Push toward it',
  whoToldMe: 'Who told me?',
  comeDownThere: 'Come down there',
  comeDownHere: 'Come down here',
  goIn: 'Go in',
  goInAndPush: 'Go in and push farther',
  askAround: 'Ask what is around here',
  shortcutClear: 'Short cut: clear it',
  walkThere: 'Walk there',
  flyThere: 'Fly there',
  somethingOutThere: 'Something is out there',
  fallenFlag: 'A flag that fell',
  lostOnDay: day => `You were here. The brambles took it back on day ${day}.`,
  toldYou: (by, where, day, km, way) =>
    `${by}${by.includes(',') ? ',' : ''} told you about this${where ? ` at ${where}` : ''}, on day ${day}. That is ${km} km ${way} of it.`,
  lightShort: km => `The light is ${km} km short of it.`,
  otherSideOfWorld: 'It is on another side of the world.',
  flagStatus: (done, total) =>
    `You planted this flag. ${done === 1 ? 'One person' : `${done} people`} out here can be understood${done < total ? `, ${total - done} not yet` : ''}.`,
  metHereFirst: known => `Met here first: ${known}.`,
  holdsLandKm: km => `It holds the land for ${km} km around it.`,
  knownForVillage: known => `Known for ${known}.`,
  knownForSight: known => `${cap(known)}.`,
  herePerson: who => `Here: ${who}.`,
  yoursNow: gives => `Yours now: ${gives}.`,
  caughtInBrambles: who => `Caught in the brambles: ${who}.`,
  bramblesHaveIt: 'The brambles have it. Somebody in there is calling.',
}

function taleFor(spot: OverlandSpot, way: string): string {
  const dir = way || 'nearby'
  if (spot.place.tale) {
    return spot.place.tale.replace(/\{Way\}/g, cap(dir)).replace(/\{way\}/g, dir)
  }
  const tongues = heardAt(spot.place.lat, spot.place.lon).map(t => t.own)
  const label = spot.place.name || small(namelessLabel(spot))
  const spoken = tongues.length ? ` People speak ${tongues.slice(0, 2).join(' and ')} there.` : ''
  return `${cap(dir)} lies ${label}.${spoken}`
}

function makeInitialWorld(): { world: OverlandWorld; hero: At } {
  const world = new OverlandWorld(loadAllPlaces())
  const startId = query.get('start') ?? 'copan'
  const first = world.get(startId) ?? world.get('copan')!
  world.land(first)
  world.understood(first, 1)
  for (const r of world.rings) r.flare = 0
  return {
    world,
    hero: { lat: first.place.lat - 0.1, lon: first.place.lon + 0.32 },
  }
}

function Preview() {
  const [loaded, setLoaded] = useState<{ globe: Globe; packed: Uint8Array } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [seedState, setSeedState] = useState(() => makeInitialWorld())
  const [version, setVersion] = useState(0)
  const [folded, setFolded] = useState(() => window.innerWidth < 700)
  const [news, setNews] = useState('')
  const newsTimer = useRef(0)
  const tourRef = useRef(0)
  const engineRef = useRef<OverlandEngine | null>(null)

  const bare = query.has('bare')
  const still = query.has('still')
  const fast = query.has('fast')

  const initialEye = useMemo<Partial<Camera> | undefined>(() => {
    const raw = query.get('at')
    if (!raw) return undefined
    const [lat, lon, s] = raw.split(',').map(Number)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined
    return { lat, lon, ...(Number.isFinite(s) && s > 0 ? { s } : {}) }
  }, [])

  useEffect(() => {
    loadGlobeImage('/world/land.png')
      .then(setLoaded)
      .catch(err => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  const announce = useCallback((text: string) => {
    setNews(text)
    clearTimeout(newsTimer.current)
    if (text) newsTimer.current = window.setTimeout(() => setNews(''), 6500)
  }, [])

  const bump = useCallback(() => setVersion(v => v + 1), [])

  const { world, hero } = seedState

  const handleClear = useCallback((spot: OverlandSpot) => {
    const before = new Set(world.visibleSpots().filter(v => v.as === 'caught').map(v => v.s))
    if (spot.goal === 0 && world.inside(spot.place).much < 0) world.land(spot)
    world.understood(spot, 1)
    bump()
    const fresh = world
      .visibleSpots()
      .filter(v => v.as === 'caught' && !before.has(v.s) && v.s !== spot)
      .map(v => v.s.place.name || small(namelessLabel(v.s)))
    announce(
      fresh.length
        ? `In sight now: ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}.`
        : 'Nothing new in sight. Ask around, or plant a flag at the edge.',
    )
  }, [world, bump, announce])

  const handleAskAround = useCallback((spot: OverlandSpot) => {
    world.talked(spot.place)
    const teller = spot.place.who ? cap(spot.place.who) : 'Somebody'
    const told = world.tell(spot.place, teller, namelessLabel(spot), (o, way) => taleFor(o, way))
    bump()
    return told ? told.told!.said : 'You know more about that than I do by now.'
  }, [world, bump])

  const handleEnter = useCallback((at: At, spot: OverlandSpot | null) => {
    if (spot) {
      if (spot.camp !== null) {
        world.understood(spot, 3)
        bump()
        announce(`Your flag holds the land for ${Math.round(spot.goal * KM)} km around it.`)
        return
      }
      if (!spot.free) {
        handleClear(spot)
        return
      }
      world.talked(spot.place)
      bump()
      announce(`Visited ${namelessLabel(spot)}. The ring glows bright again.`)
      return
    }
    const seed = seedFrom(`${at.lat.toFixed(2)},${at.lon.toFixed(2)}`) % 1000003
    const flag = world.plant({ lat: +at.lat.toFixed(3), lon: +at.lon.toFixed(3) }, seed, 'Field camp', 'a traveler out in the wild')
    flag.cast = ['a', 'b', 'c']
    world.understood(flag, 3)
    bump()
    engineRef.current?.select(flag)
    announce(`Planted a flag. It holds ${Math.round(flag.goal * KM)} km around it.`)
  }, [world, bump, announce, handleClear])

  const handlePushToward = useCallback((spot: OverlandSpot) => {
    if (!loaded) return
    const short = world.short(spot.place)
    if (!short) {
      handleEnter(spot.place, spot)
      return
    }
    const { from } = short
    const all = kmTo(from.place, spot.place)
    const out = Math.min((from.goal + 3) * KM, Math.max(all - 4.2 * KM, (from.goal - 1) * KM))
    const aim = toward(from.place, spot.place, out)
    let best: At | null = null
    let least = Infinity
    for (let dy = -9; dy <= 9; dy += 1) {
      for (let dx = -9; dx <= 9; dx += 1) {
        const at = {
          lat: aim.lat + (dy * KM * 0.9) / DEG,
          lon: turned(aim.lon + (dx * KM * 0.9) / DEG / Math.cos(aim.lat * RAD)),
        }
        if (!loaded.globe.ground[cellAt(at.lat, at.lon)]) continue
        const d = kmTo(at, aim) + kmTo(at, spot.place) * 0.5
        if (d < least && world.near(at, 20).every(o => o.camp === null)) {
          least = d
          best = at
        }
      }
    }
    if (!best) {
      announce('There is only water that way. Come down over there instead.')
      return
    }
    const target = best
    const engine = engineRef.current
    if (engine) engine.flyTo(target, Math.max(engine.eye.s, 32), false, () => handleEnter(target, null))
  }, [loaded, world, handleEnter, announce])

  const handleLandHere = useCallback((spot: OverlandSpot) => {
    const engine = engineRef.current
    if (!engine) return
    engine.flyTo(spot.place, Math.max(engine.eye.s, 32), true, () => {
      world.land(spot)
      bump()
      engine.select(spot)
      announce(`You have come down at ${namelessLabel(spot)}.`)
    })
  }, [world, bump, announce])

  const handlePassDays = useCallback((days: number) => {
    const lost = world.pass(days)
    for (const s of lost) if (s.camp === null || s.place.name) s.lost = world.day
    bump()
    announce(
      lost.length
        ? `The brambles took ${lost.map(s => namelessLabel(s)).join(', ')} back.`
        : days === 1
          ? 'A day has passed.'
          : 'A week has passed.',
    )
  }, [world, bump, announce])

  const handleLandElsewhere = useCallback(() => {
    const list = world.spots.filter(s => s.place.landing && !s.order)
    if (!list.length) return
    const next = list[Math.floor(hash2(world.day + tourRef.current++, list.length, 77) * list.length)]
    const engine = engineRef.current
    if (!engine) return
    engine.flyTo(
      { lat: next.place.lat - 0.1, lon: next.place.lon + 0.27 / Math.cos(next.place.lat * RAD) },
      32,
      true,
      () => {
        world.land(next)
        bump()
        engine.select(next)
        announce(`You have come down at ${next.place.name}.`)
      },
    )
  }, [world, bump, announce])

  const handlePaceChange = useCallback((value: number) => {
    world.pace = value
    for (const s of world.spots) if (s.ring) s.talked = world.day
    world.settle()
    bump()
  }, [world, bump])

  const handleStartOver = useCallback(() => {
    setSeedState(makeInitialWorld())
    setVersion(0)
    announce('')
  }, [announce])

  if (error) return <div className="overland-wait">This did not work: {error}</div>
  if (!loaded) return <div className="overland-wait">Drawing the world…</div>

  const visible = world.visibleSpots()
  const freeCount = visible.filter(v => v.as === 'free' && v.s.camp === null).length
  const flagCount = visible.filter(v => v.as === 'free' && v.s.camp !== null).length
  const caughtCount = visible.filter(v => v.as === 'caught').length
  const toldCount = visible.filter(v => v.as === 'told').length

  return (
    <div className={bare ? 'overland-root is-bare' : 'overland-root'}>
      <OverlandScene
        globe={loaded.globe}
        packedGlobe={loaded.packed}
        world={world}
        labels={PREVIEW_LABELS}
        initialHero={hero}
        initialEye={initialEye}
        skipIntro={fast}
        still={still}
        version={version}
        news={news}
        onEnter={handleEnter}
        onClear={handleClear}
        onAskAround={handleAskAround}
        onPushToward={handlePushToward}
        onLandHere={handleLandHere}
        onNews={announce}
        onEngineReady={eng => {
          engineRef.current = eng
          Object.assign(window, { overlandPreview: { world, engine: eng } })
        }}
      >
        <div className={`overland-panel overland-bar${folded ? ' is-folded' : ''}`}>
          <button
            type="button"
            className="overland-fold"
            aria-expanded={!folded}
            onClick={() => setFolded(f => !f)}
          >
            The world, a preview
          </button>
          {!folded ? (
            <div className="overland-inside">
              <p className="overland-hint">
                Drag to look around. Scroll to zoom, from the whole globe down to Skelly. Double-click or right-click any land to plant a flag or clear a place.
              </p>
              <div className="overland-rings">
                {world.rings.map(ring => {
                  const since = world.day - ring.talked
                  const more = ring.members.length - 1
                  const left = world.pace + 1 - since
                  const status = world.pace === 0
                    ? 'never grows back'
                    : since === 0
                      ? 'talked today'
                      : left > 0
                        ? `${since} ${since === 1 ? 'day' : 'days'} quiet, brambles in ${left}`
                        : 'brambles are taking it back'
                  const full = world.fresh(ring)
                  return (
                    <button
                      key={ring.heart.place.id}
                      type="button"
                      onClick={() => engineRef.current?.walkOrFlyTo(ring.heart)}
                    >
                      <span
                        className="overland-ring-meter"
                        style={{ '--full': String(full) } as React.CSSProperties}
                      />
                      {`${namelessLabel(ring.heart) || 'A flag'}${more ? ` and ${more} more` : ''}: ${status}`}
                    </button>
                  )
                })}
              </div>
              <p className="overland-count">
                {`Day ${world.day}. ${freeCount} free, ${flagCount} ${flagCount === 1 ? 'flag' : 'flags'}, ${caughtCount} tangled in sight, ${toldCount} question ${toldCount === 1 ? 'mark' : 'marks'}`}
              </p>
              <div className="overland-row">
                <button type="button" className="overland-btn" onClick={handleLandElsewhere}>
                  Land somewhere else
                </button>
                <button type="button" className="overland-btn overland-quiet" onClick={() => handlePassDays(1)}>
                  A day passes
                </button>
                <button type="button" className="overland-btn overland-quiet" onClick={() => handlePassDays(7)}>
                  A week passes
                </button>
                <label>
                  Brambles come back after{' '}
                  <select
                    className="overland-select"
                    value={world.pace}
                    onChange={e => handlePaceChange(Number(e.target.value))}
                  >
                    <option value={14}>2 weeks</option>
                    <option value={7}>1 week</option>
                    <option value={4}>4 days</option>
                    <option value={2}>2 days</option>
                    <option value={1}>1 day</option>
                    <option value={0}>never</option>
                  </select>
                </label>
                <button type="button" className="overland-btn overland-quiet" onClick={handleStartOver}>
                  Start over
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </OverlandScene>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Preview />)
