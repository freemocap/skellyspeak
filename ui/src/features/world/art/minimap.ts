import { layTown, type Ground, type TownSetting } from '../../../domain/world/town'
import type { LayoutSlot, RegionLook } from '../../../generated/contracts'
import { RAMPS, type Color } from './palette'
import { put, rect, sprite, type Sprite } from './pixels'

/** A village layout from high above, one pixel to a tile, for choosing between them. */
export function minimap(setting: TownSetting, slots: readonly LayoutSlot[], look: RegionLook, seed: number): Sprite {
  const map = layTown({ setting, seed, slots: slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, x: slot.x, y: slot.y, tier: 1 })) })
  const grass = RAMPS[look.grass]
  const stone = RAMPS[look.stone]
  const cliff = RAMPS[look.cliff]
  const tones: Record<Ground, Color> = {
    grass: grass[3], path: stone[4], plaza: stone[5], soil: RAMPS.dirt[1], lot: RAMPS.dirt[3], sand: RAMPS.sand[4],
    water: RAMPS.water[3], dock: RAMPS.wood[4], cliff: cliff[2], stairs: stone[4],
  }
  const art = sprite(map.width, map.height)
  map.ground.forEach((ground, index) => put(art, index % map.width, Math.floor(index / map.width), ground === 'grass' && (index * 7) % 11 === 0 ? grass[4] : tones[ground]))
  for (const { kind, x, y } of map.props) if (kind === 'tree') put(art, Math.floor(x / 16), Math.floor(y / 16) - 1, RAMPS.oak[1])
  const roof = look.roof === 'flat' ? RAMPS[look.paints[0]] : RAMPS[look.roof_paint]
  for (const { archetypeId, door } of map.plots) {
    if (archetypeId === 'plaza' || archetypeId === 'garden') continue
    rect(art, door.x - 2, door.y - 4, 6, 2, roof[4])
    rect(art, door.x - 2, door.y - 2, 6, 1, roof[2])
    rect(art, door.x - 2, door.y - 1, 6, 1, RAMPS[look.paints[0]][5])
    put(art, door.x, door.y - 1, RAMPS.wood[1])
  }
  return art
}
