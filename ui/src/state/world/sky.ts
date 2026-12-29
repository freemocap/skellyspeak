import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { nativeError } from '../../platform/ipc/workspace'
import { dayOf, loadClouds, type CloudCover } from '../../platform/world/clouds'
import { loadThunder, type Thunder } from '../../platform/world/weather'

/** What can be seen on the globe and in the sky around it, each with a switch of its own. At first it is how the
 * learner has made it, under the real sky, and nothing is written on it. */
export const FIRST_LAYERS = {
  languages: false, brambles: true, network: true, names: false, clouds: true, lightning: true,
  stars: true, planets: true, constellations: false, skyNames: false,
}
export type Layer = keyof typeof FIRST_LAYERS
export type Layers = Readonly<Record<Layer, boolean>>
/** What somebody else has seen, and tells when they are asked. */
export type Weather = 'clouds' | 'lightning'
interface Seen { clouds: CloudCover; lightning: readonly Thunder[] }
/** What has come, and what for: a day, or a while that it is good for. */
type Brought = { readonly [What in Weather]: { of: string; seen: Seen[What] } | null }

const KEPT = 'skellyspeak:layers'
const MINUTE = 60_000
/** Lightning is gathered for a quarter of an hour. */
const FRESH_MS = 10 * MINUTE

function kept(): Layers {
  try {
    const before = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(Object.entries(FIRST_LAYERS).map(([layer, on]) => [layer, typeof before[layer] === 'boolean' ? before[layer] : on])) as Layers
  } catch { return FIRST_LAYERS }
}

/** For what each of them is asked at a moment. Null is what nobody can know: where lightning struck another time than
 * now. */
const ASKED: Readonly<Record<Weather, (moment: number | null, now: number) => string | null>> = {
  clouds: (moment, now) => dayOf(new Date(moment ?? now), new Date(now)),
  lightning: (moment, now) => moment === null ? String(Math.floor(now / FRESH_MS)) : null,
}
const LOAD: { readonly [What in Weather]: (of: string) => Promise<Seen[What]> } = {
  clouds: loadClouds,
  lightning: loadThunder,
}

interface SkyState {
  layers: Layers
  /** The moment that is looked at. Null is right now. */
  moment: number | null
  weather: Brought
  /** Why something is not there. */
  trouble: Readonly<Partial<Record<Weather, string>>>
  show: (layer: Layer, on: boolean) => void
  /** Turns the clock, or back to now. */
  goTo: (moment: number | null) => void
  /** Brings what is to be seen of the moment that is looked at. */
  bring: () => Promise<void>
}

export const useSkyStore = create<SkyState>((set, get) => {
  async function bringOne<What extends Weather>(what: What): Promise<void> {
    const asked = () => ASKED[what](get().moment, Date.now())
    const of = asked()
    if (!get().layers[what] || of === null || get().weather[what]?.of === of) return
    try {
      const seen = await LOAD[what](of)
      // Somebody may have turned the clock on since.
      if (asked() === of) set(({ weather, trouble }) => ({ weather: { ...weather, [what]: { of, seen } }, trouble: { ...trouble, [what]: undefined } }))
    } catch (error) {
      if (asked() === of) set(({ weather, trouble }) => ({ weather: { ...weather, [what]: null }, trouble: { ...trouble, [what]: nativeError(error) } }))
    }
  }
  return {
    layers: kept(), moment: null, weather: { clouds: null, lightning: null }, trouble: {},
    show: (layer, on) => {
      const layers = { ...get().layers, [layer]: on }
      localStorage.setItem(KEPT, JSON.stringify(layers))
      // Whoever wants to see it goes back to now where the clock has been turned.
      set(on && layer === 'lightning' ? { layers, moment: null } : { layers })
    },
    goTo: moment => set({ moment }),
    bring: async () => { await Promise.all([bringOne('clouds'), bringOne('lightning')]) },
  }
})

/** Everything that the globe and the sky are drawn from. */
export interface EarthView {
  layers: Layers
  moment: number | null
  clouds: CloudCover | null
  lightning: readonly Thunder[]
}

/** How the globe looks, by the switches and the clock. It brings the weather for as long as somebody looks at it. */
export function useEarthView(active = true): EarthView {
  const { layers, moment, weather, bring } = useSkyStore()
  const { clouds, lightning } = layers
  useEffect(() => {
    if (!active) return
    // Whoever turns the clock passes many days on the way.
    const wait = setTimeout(() => void bring(), moment === null ? 0 : 500), again = setInterval(() => void bring(), FRESH_MS)
    return () => { clearTimeout(wait); clearInterval(again) }
  }, [active, bring, moment, clouds, lightning])
  return useMemo(() => ({
    layers, moment,
    clouds: clouds ? weather.clouds?.seen ?? null : null,
    lightning: lightning && moment === null ? weather.lightning?.seen ?? [] : [],
  }), [layers, moment, clouds, lightning, weather])
}
