import { TILE } from '../../../../domain/world/town'
import { framesOf, landmark, type Landmark } from '../landmarks'
import { castle, observatory, station } from './built'
import { dunes, mountain, volcano } from './hills'
import { abbey, mosque, shrine } from './holy'
import { ruins, steps } from './old'
import { arch, canyon, cave, glacier, waterfall } from './rocks'
import { drawn, type Scene, type Where } from './scene'
import { canoe, island, lake, lighthouse, oasis, spring } from './shores'
import { acacia, forest } from './woods'

export type { Piece, Scene, Where } from './scene'
export { lifted } from './scene'

/** Everything that more than a few places of the world are known for is built out of many things, on land of its own. */
const SCENES: Partial<Record<Landmark, (where: Where) => Scene>> = {
  mountain, volcano, ash: volcano, dunes, canyon, arch, cave, glacier, waterfall, lake, island, oasis, canoe, lighthouse, spring, pools: spring,
  forest, ceiba: forest, quetzal: forest, acacia, ruins: where => ruins(where), temple: steps, castle, shrine, abbey, mosque, observatory, station,
}

/** How tall the picture of anything else is, in pixels. */
const HIGH = 92

export function sightScene(kind: Landmark, where: Where): Scene {
  const scene = SCENES[kind]
  if (scene) return scene(where)
  const pictures = Array.from({ length: framesOf(kind) }, (_, frame) => landmark(kind, HIGH, where.seed, { look: where.look, warm: where.warm, land: where.land, grounded: true }, frame)), [{ width }] = pictures
  return { wide: Math.ceil(width / TILE), deep: 3, pieces: [{ key: kind, x: 0, back: 0, shade: Math.round(width * 0.5), draw: () => pictures.map(art => drawn(art)) }] }
}
