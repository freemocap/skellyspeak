/** Where the planets stand among the stars, good to a fraction of a degree for the years 1800 to 2050. They come from
 * the orbits that NASA's Jet Propulsion Laboratory gives for just this: E. M. Standish, "Keplerian Elements for
 * Approximate Positions of the Major Planets", table 1 (https://ssd.jpl.nasa.gov/planets/approx_pos.html). */
export type PlanetId = 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune'

/** A planet as it is seen from the Earth: on a sphere around it like the stars, toward the point of spring, a quarter
 * turn east of it, and north. */
export interface Planet { readonly id: PlanetId; readonly x: number; readonly y: number; readonly z: number }

/** How long and how flat an orbit is, how far it leans, and where the planet is on it, in astronomical units and
 * degrees at the start of the year 2000; and how much of that changes in a hundred years. */
type Orbit = readonly [size: number, flat: number, lean: number, around: number, nearest: number, rises: number]
const ORBITS: Readonly<Record<PlanetId | 'earth', readonly [Orbit, Orbit]>> = {
  mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
}
const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const
const RAD = Math.PI / 180
/** How far the way of the Earth around the sun leans against its equator. */
const TILT = 23.43928 * RAD

/** From the sun, in the plane that the Earth goes around in. */
function fromSun(id: PlanetId | 'earth', centuries: number): readonly [number, number, number] {
  const [start, change] = ORBITS[id]
  const [size, flat, lean, around, nearest, rises] = start.map((value, nth) => value + change[nth] * centuries)
  const mean = (around - nearest) * RAD
  // A planet is the faster the nearer it is to the sun: Kepler's equation, solved step by step.
  let off = mean + flat * Math.sin(mean)
  for (let step = 0; step < 6; step += 1) off += (mean - off + flat * Math.sin(off)) / (1 - flat * Math.cos(off))
  const [a, b] = [size * (Math.cos(off) - flat), size * Math.sqrt(1 - flat * flat) * Math.sin(off)]
  const [w, o, i] = [(nearest - rises) * RAD, rises * RAD, lean * RAD]
  const [along, across] = [a * Math.cos(w) - b * Math.sin(w), a * Math.sin(w) + b * Math.cos(w)]
  return [along * Math.cos(o) - across * Math.sin(o) * Math.cos(i), along * Math.sin(o) + across * Math.cos(o) * Math.cos(i), across * Math.sin(i)]
}

export function planetsAt(at: Date): Planet[] {
  const centuries = (at.getTime() / 86_400_000 - 10_957.5) / 36_525
  const here = fromSun('earth', centuries)
  return PLANETS.map(id => {
    const [a, b, c] = fromSun(id, centuries).map((value, axis) => value - here[axis])
    const [y, z, far] = [b * Math.cos(TILT) - c * Math.sin(TILT), b * Math.sin(TILT) + c * Math.cos(TILT), Math.hypot(a, b, c)]
    return { id, x: a / far, y: y / far, z: z / far }
  })
}
