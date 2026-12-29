import { noise2 } from '../../../domain/world/noise'
import type { Country, Outland } from '../../../domain/world/outskirts'
import { TILE, type TownMap } from '../../../domain/world/town'
import type { RegionLook } from '../../../generated/contracts'
import { groundShadow } from '../art/furniture'
import { outToSea, paintingGround, type GroundArt, type GroundMap } from '../art/ground'
import { CLEAR } from '../art/palette'
import { glaze, type Sprite } from '../art/pixels'
import { HUSHED, hush } from '../art/thorns'
import type { Box } from './scenery'

/** All the ground of a village and of the country around it, as it is seen: with the shade of whatever stands there, and
 * without its colors where the brambles have it. This is by far the most work in drawing a village, and nothing in here
 * needs the page, so that a worker can do it. */

export interface LandOrder {
  map: GroundMap
  held: Uint8Array
  /** Which part of it is the village, in tiles. */
  village: { left: number; top: number; width: number; height: number }
  look: Pick<RegionLook, 'grass' | 'paving' | 'stone' | 'cliff'>
  seed: number
  snowy: boolean
  /** Whatever casts a shade, by the point where it stands, counted from the corner of the village. */
  shades: readonly { x: number; y: number; shade: number }[]
  /** Whether there are any brambles at all. */
  overrun: boolean
  /** What the map has here. */
  onMap: Outland | null
}
export interface LandArt extends GroundArt { /** Where any of the water moves. */ waterBounds: Box | null }

export const landOrder = ({ map, held, left, top, onMap }: Country, inside: TownMap, rest: Omit<LandOrder, 'map' | 'held' | 'village' | 'onMap'>): LandOrder => ({
  ...rest, onMap, look: { grass: rest.look.grass, paving: rest.look.paving, stone: rest.look.stone, cliff: rest.look.cliff }, held, village: { left, top, width: inside.width, height: inside.height },
  map: { width: map.width, height: map.height, setting: map.setting, ground: map.ground, plaza: map.plaza },
})

export function* paintingLand(order: LandOrder): Generator<void, LandArt, void> {
  const { map, look, seed, snowy, village, shades, onMap } = order
  const ground = yield* paintingGround(map, look, seed, snowy, village, onMap)
  yield
  for (const shade of shades) castShade(ground.land, shade, village)
  if (order.overrun) yield* fading(ground, order)
  yield
  return { ...ground, waterBounds: moving(ground.waves) }
}

/** Shade lies on the ground, a little to the right of whatever casts it. */
function castShade(land: Sprite, item: LandOrder['shades'][number], { left: aside, top: above }: LandOrder['village']): void {
  const shade = groundShadow(item.shade, Math.round(item.shade * 0.3) + 2)
  const left = item.x - (shade.width >> 1) + 3 + aside * TILE
  const top = item.y - (shade.height >> 1) + above * TILE
  for (let y = 0; y < shade.height; y += 1) for (let x = 0; x < shade.width; x += 1) {
    const tone = shade.data[y * shade.width + x]
    if (tone !== CLEAR) glaze(land, left + x, top + y, tone)
  }
}

/** Out at sea the brambles lose what they have: how many tiles from the shore they still have all of it, and none. */
const ASHORE = { sure: 2, last: 7 }

/** The color goes out of the ground wherever they have it, with a ragged edge. */
function* fading({ land, waves }: GroundArt, { map: { width, height, ground }, held, village: { left, top } }: LandOrder): Generator<void, void, void> {
  const at = (x: number, y: number) => Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))
  const out = outToSea({ width, height, ground })
  const strength = Float32Array.from(held, (theirs, tile) => theirs * Math.max(0, Math.min(1, (ASHORE.last - out[tile]) / (ASHORE.last - ASHORE.sure))))
  for (let ty = 0; ty < height; ty += 1) {
    yield
    for (let tx = 0; tx < width; tx += 1) {
      // Only at their edge does it take more than a look at the tile.
      const here = strength[at(tx, ty)]
      let even = true
      for (let dy = -2; dy <= 2 && even; dy += 1) for (let dx = -2; dx <= 2 && even; dx += 1) even = strength[at(tx + dx, ty + dy)] === here
      if (even && here === 0) continue
      for (let y = ty * TILE; y < (ty + 1) * TILE; y += 1) for (let x = tx * TILE; x < (tx + 1) * TILE; x += 1) {
        let amount = here
        if (!even) {
          const u = x / TILE - 0.5 + (noise2(x / 9, y / 9, 71) - 0.5) * 1.4, v = y / TILE - 0.5 + (noise2(x / 9, y / 9, 72) - 0.5) * 1.4
          const [column, row] = [Math.floor(u), Math.floor(v)], [across, down] = [u - column, v - row]
          const upper = strength[at(column, row)] * (1 - across) + strength[at(column + 1, row)] * across
          const lower = strength[at(column, row + 1)] * (1 - across) + strength[at(column + 1, row + 1)] * across
          amount = Math.max(0, Math.min(1, (upper * (1 - down) + lower * down - 0.25) / 0.5))
        }
        if (amount <= 0) continue
        const index = y * width * TILE + x
        land.data[index] = hush(land.data[index], amount * HUSHED)
        const [ix, iy] = [x - left * TILE, y - top * TILE]
        if (ix < 0 || iy < 0 || ix >= waves[0].width || iy >= waves[0].height) continue
        const inside = iy * waves[0].width + ix
        for (const { data } of waves) if (data[inside] !== CLEAR) data[inside] = hush(data[inside], amount * HUSHED)
      }
    }
  }
}

function moving(waves: readonly Sprite[]): Box | null {
  let [left, top, right, bottom] = [waves[0].width, waves[0].height, -1, -1]
  for (const { width, height, data } of waves) for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (data[y * width + x] === CLEAR) continue
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 }
}
