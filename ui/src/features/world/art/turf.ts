import type { Kind } from '../../../domain/world/land'
import { RAMPS, mix, type Ramp } from './palette'

/** What grows on the ground of each kind of land, by its tones: on the map, and far enough out around every village. */

export const blend = (a: Ramp, b: Ramp, t: number): Ramp => a.map((tone, i) => mix(tone, b[i], t)) as unknown as Ramp

export const TURF: Readonly<Record<Kind, Ramp>> = {
  ice: RAMPS.snow,
  tundra: blend(RAMPS.alpine, RAMPS.limestone, 0.4),
  taiga: blend(RAMPS.alpine, RAMPS.pine, 0.35),
  temperate: RAMPS.meadow,
  steppe: blend(RAMPS.dry, RAMPS.meadow, 0.35),
  desert: RAMPS.sand,
  savanna: blend(RAMPS.dry, RAMPS.meadow, 0.16),
  jungle: blend(RAMPS.meadow, RAMPS.lush, 0.45),
  rock: blend(RAMPS.alpine, RAMPS.stone, 0.5),
  snowcap: RAMPS.snow,
}
