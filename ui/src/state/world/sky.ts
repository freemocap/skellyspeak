import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { nativeError } from '../../platform/ipc/workspace'
import { dayOf, loadClouds, type CloudCover } from '../../platform/world/clouds'
import { loadThunder, type Thunder } from '../../platform/world/weather'

/** What can be seen on the globe and in the sky around it, each with a switch of its own that says nothing about any other.
 * At first it is how the learner has made it, with their languages in color, under the real sky, and nothing is written on it. */
export const FIRST_LAYERS = {
  languages: true, brambles: true, network: true, names: false, games: true, clouds: true, lightning: true,
  stars: true, planets: true, constellations: false, skyNames: false,
}
export type Layer = keyof typeof FIRST_LAYERS
export type Layers = Readonly<Record<Layer, boolean>>
/** What somebody else has seen, and tells when they are asked. */
export type Weather = 'clouds' | 'lightning'
interface Seen { clouds: CloudCover; lightning: readonly Thunder[] }
/** What has come, and what for: a day, or a while that it is good for. */
type Brought = { readonly [What in Weather]: { of: string; seen: Seen[What] } | null }

/** Which languages have a color: the learner's own, those that can be learned, or every one there is. */
export const AMONG = ['mine', 'supported', 'all'] as const
export type Among = typeof AMONG[number]

const KEPT = 'skellyspeak:layers', KEPT_AMONG = 'skellyspeak:among'
const MINUTE = 60_000
/** Lightning is gathered for a quarter of an hour. */
const FRESH_MS = 10 * MINUTE

/** How the switches were left. */
function kept(): { layers: Layers; among: Among } {
  try {
    const before = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, unknown>
    const layers = Object.fromEntries(Object.entries(FIRST_LAYERS).map(([layer, on]) => [layer, typeof before[layer] === 'boolean' ? before[layer] : on])) as Layers
    const among = AMONG.find(one => one === localStorage.getItem(KEPT_AMONG))
    // Up to 5.6.0 there was nothing to choose among. The learner's own languages had their colors with the switch off as well,
    // and on it was for all there are. Brambles were off on the globe alone, and not where somebody walks about.
    return among ? { layers, among } : { layers: { ...layers, languages: true, brambles: true }, among: before.languages === true ? 'all' : 'mine' }
  } catch { return { layers: FIRST_LAYERS, among: 'mine' } }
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
  among: Among
  show: (layer: Layer, on: boolean) => void
  choose: (among: Among) => void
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
  /** Both together: `kept()` knows by them whether somebody has used the switches as they are now. */
  const keep = () => { localStorage.setItem(KEPT, JSON.stringify(get().layers)); localStorage.setItem(KEPT_AMONG, get().among) }
  return {
    ...kept(), moment: null, weather: { clouds: null, lightning: null }, trouble: {},
    show: (layer, on) => {
      const layers = { ...get().layers, [layer]: on }
      // Whoever wants to see it goes back to now where the clock has been turned.
      set(on && layer === 'lightning' ? { layers, moment: null } : { layers })
      keep()
    },
    choose: among => { set({ among }); keep() },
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
  /** A map of languages: a color for each, by the numbers of `babel()`, and which of them have it and a name, by their codes.
   * Null is all of them. Without it those glow that somebody is here for, and nothing is written there. */
  chart?: { inks: readonly number[]; among: ReadonlySet<string> | null }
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
