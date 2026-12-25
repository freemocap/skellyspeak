import { useEffect, useMemo } from 'react'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { goToPlace, setInside, setWorldVolumes, type Place } from '../../../platform/audio/world/world-sound'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldSoundStore } from '../../../state/settings/world-sound'
import { regionOf } from '../residents'
import { TUNES, tuneOf } from './tunes'

/** Volumes are set by ear: half way along the slider should sound half as loud, and how loud
 * something sounds grows more slowly than its waves do. */
const byEar = (percent: number) => (percent / 100) ** (5 / 3)
/** Footsteps, wind and water against the app's other effects, which share their volume: at the
 * volume those start with, they are only just there. */
const UNDERFOOT = 0.87

/** Everything there is to hear in the world while it is on screen: the music of the place,
 * and by day and by night what lives there. `water` is how near the learner is to some, and
 * where it is `quiet` there is only the wind. */
export function useWorldSound({ active, catalog, village, now, water, talking, quiet = false, indoors = false }: {
  active: boolean
  catalog: WorldCatalog | null
  /** Null on the map. */
  village: VillageView | null
  now: Date
  water: number
  talking: boolean
  quiet?: boolean
  /** Behind a door, where little of all that comes through. */
  indoors?: boolean
}): void {
  const settings = useSettingsStore(state => state.settings)
  const { music, muted } = useWorldSoundStore()
  const master = settings?.master_volume ?? 100
  const effects = settings?.effects_volume ?? 0
  useEffect(() => {
    const all = muted ? 0 : byEar(master)
    setWorldVolumes({ music: all * byEar(music), effects: all * UNDERFOOT * effects / 100 })
  }, [master, music, effects, muted])

  const night = village !== null && darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6
  const awake = village?.awake ?? true
  const place = useMemo((): Place | null => {
    if (!active || !catalog) return null
    if (!village) return { tune: quiet ? null : TUNES.map, night: false, surroundings: { wind: 0.8, water: 0, sea: 0, crickets: 0, birds: null } }
    const { look } = regionOf(catalog, village)
    const harbor = catalog.templates.templates.find(entry => entry.id === village.templateId)?.setting === 'harbor'
    // While a village sleeps there is only the wind.
    return {
      tune: awake ? tuneOf(village.regionId) : null, night,
      surroundings: indoors ? { wind: 0.12, water: 0, sea: 0, crickets: night ? 0.2 : 0, birds: null } : { wind: awake ? 0.45 : 0.9, water, sea: harbor ? 0.55 : 0, crickets: night ? 1 : 0, birds: night || !awake ? null : look.roof === 'flat' || look.wall === 'stone' ? 'doves' : 'song' },
    }
  }, [active, catalog, village?.id, village?.regionId, village?.templateId, awake, night, water, quiet, indoors])
  useEffect(() => { goToPlace(place) }, [place])
  useEffect(() => () => goToPlace(null), [])
  useEffect(() => { setInside(talking) }, [talking])
}
