import { useEffect, useRef } from 'react'
import { toCanvas } from '../art/canvas'
import { skelly } from '../art/people'
import { figureSheet } from './folk'
import type { Scenery } from './scenery'
import { createTownView } from './view'

/** World pixels shown, and the whole-number zoom they are drawn at. */
const VIEW = { width: 164, height: 104 }

/** A plot as it will look once the work is done, cut from the finished village and
 * drawn by the same painter, with the learner in front for scale. */
export function PlotPicture({ scenery, slotId, label }: { scenery: Promise<Scenery>; slotId: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let gone = false
    void scenery.then(drawn => {
      const element = canvas.current
      const site = drawn.sites.get(slotId)
      const plot = drawn.map.plots.find(entry => entry.slotId === slotId)
      if (gone || !element || !site || !plot) return
      const zoom = Math.max(1, Math.round((element.clientWidth * (window.devicePixelRatio || 1)) / VIEW.width))
      const view = createTownView(element)
      view.resize(VIEW.width * zoom, VIEW.height * zoom)
      const lowest = site.y + site.box.top + site.box.height
      const hero = { x: site.x + Math.min(52, site.box.width / 2 + 10), y: lowest + 7 }
      const eye = {
        x: Math.max(0, Math.min(drawn.land.width - VIEW.width, Math.round(site.x + site.box.left + site.box.width / 2 - VIEW.width / 2))),
        y: Math.max(0, Math.min(drawn.land.height - VIEW.height, lowest + 16 - VIEW.height)),
      }
      view.draw({
        scenery: drawn, lens: { zoom, width: VIEW.width, height: VIEW.height }, eye, clock: 0, sunDegrees: 60, still: true,
        figures: [{ id: 'hero', ...hero, heading: 'down', frame: 0, sheet: toCanvas(figureSheet(skelly)), lift: 0 }],
        motes: [], picked: null, hero, veils: new Map(), xray: null, stirs: new Map(), jolt: null, mark: null, flights: [], turn: null,
      })
      element.dataset.drawn = ''
    })
    return () => { gone = true }
  }, [scenery, slotId])
  return <canvas ref={canvas} className="plot-picture" role="img" aria-label={label} />
}
