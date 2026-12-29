import { TILE } from '../../src/domain/world/town'
import { WATER_FRAMES } from '../../src/features/world/art/ground'
import type { LandArt, LandOrder } from '../../src/features/world/town/land'

/// The ground of a village and of all the country around it, without anything painted on it. In the app a worker takes
/// about a second for that beside the page. For a test in which nothing is drawn it is most of the time that it takes.
/// `land.test.ts` looks at what is really painted there. Use it as
/// `vi.mock('./town/land-worker', () => import('../../../tests/mocks/bare-land'))`.

const bare = (across: number, down: number) => ({ width: across * TILE, height: down * TILE, data: new Uint32Array(across * down * TILE * TILE) })

export const layLand = async ({ map, village }: LandOrder): Promise<LandArt> => ({
  land: bare(map.width, map.height),
  waves: Array.from({ length: WATER_FRAMES }, () => bare(village.width, village.height)),
  waterBounds: null,
})
