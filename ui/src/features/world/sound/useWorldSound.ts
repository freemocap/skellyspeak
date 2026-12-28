import { useEffect, useMemo } from 'react'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { SILENCE } from '../../../platform/audio/world/surroundings'
import { goToPlace, setInside, setWorldVolumes, type Place } from '../../../platform/audio/world/world-sound'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldSoundStore } from '../../../state/settings/world-sound'
import { TUNES, tuneAt } from './tunes'

/** Volumes are set by ear: half way along the slider should sound half as loud, and how loud
 * something sounds grows more slowly than its waves do. */
const byEar = (percent: number) => (percent / 100) ** (5 / 3)
/** Footsteps and surroundings against the app's other effects, which share their volume: at the
 * volume those start with, they are only just there. */
const UNDERFOOT = 0.87

/** Everything there is to hear in the world while it is on screen: the music of the place,
 * and by day and by night what lives there. `water` is how near the learner is to some. Over the
 * globe there is only music: nothing down there can be heard from so far away. */
export function useWorldSound({ active, catalog, village, now, water, talking, indoors = false }: {
  active: boolean
  catalog: WorldCatalog | null
  /** Null on the map. */
  village: VillageView | null
  now: Date
  water: number
  talking: boolean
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
    if (!village) return { tune: TUNES.map, night: false, surroundings: SILENCE }
    const { look } = village
    const harbor = catalog.templates.templates.find(entry => entry.id === village.templateId)?.setting === 'harbor'
    // While a village sleeps there is only a gust now and then.
    return {
      tune: awake ? tuneAt({ lat: village.globeLat, lon: village.globeLon }, village.regionId, catalog.regions.regions) : null, night,
      surroundings: indoors ? { ...SILENCE, crickets: night ? 0.2 : 0 } : {
        wind: awake ? 0 : 1,
        // By a harbor all water is the sea, with its waves.
        water: harbor ? 0 : water, sea: harbor ? 0.45 + 0.55 * water : 0, crickets: night ? 1 : 0,
        birds: night || !awake ? null : look.roof === 'flat' || look.wall === 'stone' ? 'doves' : 'song',
      },
    }
  }, [active, catalog, village?.id, village?.regionId, village?.templateId, awake, night, water, indoors])
  useEffect(() => { goToPlace(place) }, [place])
  useEffect(() => () => goToPlace(null), [])
  useEffect(() => { setInside(talking) }, [talking])
}
