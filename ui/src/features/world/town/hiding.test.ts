import { expect, it } from 'vitest'
import { TILE } from '../../../domain/world/town'
import { hiding } from './hiding'
import type { Scenery, Thing } from './scenery'

/** A hedge as wide as three tiles and as tall as somebody, standing at the foot of the fifth row. */
const hedge = { key: 'hedge', x: 5 * TILE + 8, y: 5 * TILE, depth: 5 * TILE, box: { left: -24, top: -32, width: 48, height: 32 } } as Thing
const hidden = hiding({ map: { width: 12, height: 12 }, things: [hedge] } as unknown as Scenery)

it('whoever stands behind something tall cannot be seen, and whoever stands in front of it or beside it can', () => {
  expect(hidden({ x: 5, y: 4 })).toBe(true)
  expect(hidden({ x: 5, y: 5 })).toBe(false)
  expect(hidden({ x: 8, y: 4 })).toBe(false)
  // Far enough behind it, they stand clear of its top.
  expect(hidden({ x: 5, y: 2 })).toBe(false)
})
