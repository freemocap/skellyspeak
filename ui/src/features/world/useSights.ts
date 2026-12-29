import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { sunHeight } from '../../domain/world/sun'
import type { VillageView } from '../../generated/contracts'
import { reportFault } from '../../platform/diagnostics/faults'
import { useSkyStore } from '../../state/world/sky'
import { useWorldStore } from '../../state/world/world'
import { breathe } from './art/canvas'
import type { OverlandEngine } from './overland/engine'
import type { OverlandSpot } from './overland/state'
import { portraitOf, type Portrait } from './town/portrait'
import type { Scenery } from './town/scenery'
import { drawVillage, forgetVillages, sceneryPlan } from './town/studio'

/** So many of the places that somebody may go to next are drawn before they do. */
const AHEAD = 2
/** So long after somebody has left all villages behind their pictures are given up, in milliseconds. */
const LEFT_BEHIND_MS = 20_000

/** Whether there are any brambles to be seen on the map. A village stands in the same land. */
const brambly = () => useSkyStore.getState().layers.brambles

/** What villages look like from above, for a map that goes on into them. */
export function useSights(map: RefObject<OverlandEngine | null>, now: () => Date) {
  /** Draws one as it is now, or as it was `drawn` for whoever is leaving it. */
  const portray = useCallback(async (village: VillageView, drawn?: Scenery): Promise<Portrait> => {
    const { catalog, snapshot } = useWorldStore.getState(), at = now()
    if (!catalog || !snapshot) throw new Error('A village was to be drawn before anything was read.')
    const scenery = drawn ?? await drawVillage(sceneryPlan(village, catalog, at, brambly() ? snapshot.overland.places : null)), { globeLat: lat, globeLon: lon } = village
    return portraitOf(village.regionId, { lat, lon }, scenery, sunHeight(lat, lon, at), breathe)
  }, [now])

  const wanted = useRef<readonly OverlandSpot[]>([])
  const drawing = useRef(false)
  const leaving = useRef(0)
  useEffect(() => () => clearTimeout(leaving.current), [])
  /** Whoever comes close to a village that they know finds it drawn: one after the other, the likeliest first. */
  const prepare = useCallback((spots: readonly OverlandSpot[]) => {
    wanted.current = spots
    clearTimeout(leaving.current)
    if (spots.length === 0) leaving.current = window.setTimeout(() => {
      if (drawing.current || map.current?.diving?.() !== false) return
      map.current.forget?.()
      forgetVillages()
    }, LEFT_BEHIND_MS)
    if (drawing.current) return
    drawing.current = true
    const next = (): VillageView | undefined => {
      const villages = useWorldStore.getState().snapshot?.villages ?? []
      return wanted.current.flatMap(({ place }) => villages.find(({ regionId }) => regionId === place.id) ?? []).slice(0, AHEAD).find(({ regionId }) => map.current?.portrays?.(regionId) === false)
    }
    const drawAll = async () => {
      for (let village = next(); village; village = next()) {
        const before = brambly(), [here, portrait] = [map.current, await portray(village)]
        if (here !== map.current || here?.diving?.()) return
        if (before === brambly()) here?.portray?.(portrait)
      }
    }
    // Without it they only see the sign of the place for longer.
    drawAll().catch((error: unknown) => reportFault('Drawing a village on the map', error)).finally(() => { drawing.current = false })
  }, [map, portray])

  const brambles = useSkyStore(state => state.layers.brambles), drawnWith = useRef(brambles)
  useEffect(() => {
    if (drawnWith.current === brambles) return
    drawnWith.current = brambles
    if (map.current?.diving?.()) return
    map.current?.forget?.()
    prepare(wanted.current)
  }, [brambles, map, prepare])

  return { portray, prepare }
}
