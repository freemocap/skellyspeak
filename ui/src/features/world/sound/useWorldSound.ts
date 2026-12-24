import { useEffect, useMemo } from 'react'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { goToPlace, setInside, setWorldVolumes, type Place } from '../../../platform/audio/world/world-sound'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldSoundStore } from '../../../state/settings/world-sound'
import { regionOf } from '../residents'
import { TUNES, tuneOf } from './tunes'

/** Volumes are set by ear: half way along the slider should sound half as loud. */
const byEar = (percent: number) => (percent / 100) ** 0.6
/** Where the sliders stand to begin with. There, everything is as loud as it was made. */
const START = { music: 60, effects: 20 } as const

/** Everything there is to hear in the world while it is on screen: the music of the place,
 * and by day and by night what lives there. `water` is how near the learner is to some. */
export function useWorldSound({ active, catalog, village, now, water, talking }: {
  active: boolean
  catalog: WorldCatalog | null
  /** Null on the map. */
  village: VillageView | null
  now: Date
  water: number
  talking: boolean
}): void {
  const settings = useSettingsStore(state => state.settings)
  const { music, muted } = useWorldSoundStore()
  useEffect(() => {
    if (!settings) return
    const { master_volume: master, effects_volume: effects, reward_sounds: wanted } = settings
    setWorldVolumes({
      music: muted ? 0 : byEar(master) * byEar(music) / byEar(START.music),
      effects: muted || wanted === 'no' ? 0 : byEar(master) * Math.min(2, byEar(effects) / byEar(START.effects)),
    })
  }, [settings, music, muted])

  const night = village !== null && darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6
  const place = useMemo((): Place | null => {
    if (!active || !catalog) return null
    if (!village) return { tune: TUNES.map, night: false, surroundings: { wind: 0.8, water: 0, sea: 0, crickets: 0, birds: null } }
    const { look } = regionOf(catalog, village)
    const harbor = catalog.templates.templates.find(entry => entry.id === village.templateId)?.setting === 'harbor'
    return {
      tune: tuneOf(village.regionId), night,
      surroundings: { wind: 0.45, water, sea: harbor ? 0.55 : 0, crickets: night ? 1 : 0, birds: night ? null : look.roof === 'flat' || look.wall === 'stone' ? 'doves' : 'song' },
    }
  }, [active, catalog, village?.id, village?.regionId, village?.templateId, night, water])
  useEffect(() => { goToPlace(place) }, [place])
  useEffect(() => () => goToPlace(null), [])
  useEffect(() => { setInside(talking) }, [talking])
}
