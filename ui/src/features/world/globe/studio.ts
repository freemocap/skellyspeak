import { ATLAS_SIZE, surveying, type Atlas } from '../../../domain/world/atlas'
import { paced } from '../../../domain/world/work'
import { breathe } from '../art/canvas'
import { brewWeather, createPlanet, type Planet } from './planet'

/** The planet, ready to be painted from any side. */
export interface Orrery { atlas: Atlas; planet: Planet }

let drawn: Promise<Orrery> | null = null

/** Draw up the world once and keep it: every visit to the map shares it. */
export function drawPlanet(): Promise<Orrery> {
  drawn ??= paced(surveying(ATLAS_SIZE.width, ATLAS_SIZE.height), breathe).then(async atlas => {
    await breathe()
    const weather = brewWeather(4)
    await breathe()
    return { atlas, planet: createPlanet(atlas, weather) }
  })
  drawn.catch(() => { drawn = null })
  return drawn
}
