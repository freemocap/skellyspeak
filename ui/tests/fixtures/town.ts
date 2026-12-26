import type { Tile } from '../../src/domain/world/route'
import { canStand, type TownMap, type TownPlan } from '../../src/domain/world/town'
import { worldCatalog } from './world'

/** Every village layout the app ships (those with a plaza for `layTown`), by name, for `describe.each`. */
export const layouts = worldCatalog.templates.templates
  .filter(template => template.layout_slots.some(slot => slot.archetype_id === 'plaza'))
  .map(template => [template.id, template] as const)

type Layout = typeof worldCatalog.templates.templates[number]

/** A plan for a shipped layout with every place built to the same stage. The square
 * is there from the first day. */
export const planAt = (layout: Layout, seed: number, tier: number): TownPlan => ({
  setting: layout.setting, seed,
  slots: layout.layout_slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, x: slot.x, y: slot.y, tier: Math.max(slot.archetype_id === 'plaza' ? 1 : 0, tier) })),
})

/** Whether somebody walking in from the road can get to a tile. */
export function walkableFrom(map: TownMap): (tile: Tile) => boolean {
  const seen = new Set([`${map.arrival.x},${map.arrival.y}`])
  const ahead = [map.arrival]
  for (let tile = ahead.pop(); tile; tile = ahead.pop()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const next = { x: tile.x + dx, y: tile.y + dy }
    const key = `${next.x},${next.y}`
    if (seen.has(key) || !canStand(map, next.x, next.y)) continue
    seen.add(key)
    ahead.push(next)
  }
  return tile => seen.has(`${tile.x},${tile.y}`)
}
