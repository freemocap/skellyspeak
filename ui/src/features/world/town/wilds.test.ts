// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { recordCanvases, type Stroke } from '../../../../tests/fixtures/canvas'
import { TILE, layTown, type TownSetting } from '../../../domain/world/town'
import { OPEN_SEA } from '../art/ground'
import { PIECE, growWilds, type Layer } from './wilds'

const SLOTS = [['square', 'plaza', 0.5, 0.45], ['centre', 'welcome', 0.72, 0.8], ['shop', 'shop', 0.75, 0.55]] as const
const mapOf = (setting: TownSetting) => layTown({ setting, seed: 7, slots: SLOTS.map(([slotId, archetypeId, x, y]) => ({ slotId, archetypeId, x, y, tier: 1 })) })

let canvases: ReturnType<typeof recordCanvases>
beforeEach(() => { canvases = recordCanvases() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** Everything that was drawn into a layer, in world pixels. */
const drawnIn = ({ art, x, y }: Layer): Stroke[] => canvases.on(art).filter(({ kind }) => kind === 'image').map(stroke => ({ ...stroke, x: stroke.x + x, y: stroke.y + y }))

it('leaves the village itself alone, and hides nobody who stands at its lower edge', () => {
  const map = mapOf('crossroads'), [width, height] = [map.width * TILE, map.height * TILE]
  const { behind, before, whole, hem } = growWilds(map)
  expect(hem).toBeNull()
  // Nothing reaches farther in than two tiles, from any side.
  for (const { x, y, width: wide, height: high } of drawnIn(behind)) expect(Math.min(x + wide, width - x, y + high)).toBeLessThan(2 * TILE)
  // Whoever is there is two dozen pixels tall. Their head and shoulders always show.
  const below = drawnIn(before!).filter(({ x, width: wide }) => x + wide > TILE && x < width - TILE)
  expect(below.length).toBeGreaterThan(40)
  for (const { y } of below) expect(y).toBeGreaterThan(height - 20)
  // The way into the dark goes on past the village on every side.
  expect(whole.left).toBeLessThan(-100); expect(whole.top).toBeLessThan(-100)
  expect(whole.right).toBeGreaterThan(width + 100); expect(whole.bottom).toBeGreaterThan(height + 100)
})

it('has the open sea below a harbor, with thorns only on the land to both sides', () => {
  const map = mapOf('harbor')
  const { behind, before, hem, whole } = growWilds(map)
  expect(before).toBeNull()
  const sea = map.ground.indexOf('water') / map.width * TILE
  for (const layer of [behind, hem!]) for (const { y, height } of drawnIn(layer)) expect(y + height).toBeLessThan(sea + TILE)
  expect(whole.bottom).toBeLessThan(sea + TILE)
  expect(hem!.art.width).toBe(PIECE.width)
  // On the beach they end where they stand, and not in a line.
  for (const layer of [behind, hem!]) for (const { y, height } of drawnIn(layer)) expect(y + height).toBeLessThanOrEqual(layer.y + layer.art.height)
})

it('lets the ground go on to both sides no farther than it takes to see a pier twice', () => {
  const map = mapOf('harbor'), { side, below, sea } = growWilds(map).rim
  const planks = map.ground.flatMap((ground, index) => ground === 'dock' ? [index % map.width] : [])
  expect(planks.length).toBeGreaterThan(0)
  for (const column of planks) expect(Math.min(column, map.width - 1 - column) * TILE).toBeGreaterThanOrEqual(side)
  expect(side).toBeGreaterThan(100)
  // From there on it is nothing but water, but for the pier.
  const lower = map.ground.slice(Math.floor(sea! / TILE) * map.width)
  expect(lower.length).toBeGreaterThan(2 * map.width)
  expect(new Set(lower)).toEqual(new Set(['water', 'dock']))
  expect(below).toBeLessThan(OPEN_SEA)
  // Everywhere else only so much that a road does not end in a line under the first thorns.
  expect(growWilds(mapOf('crossroads')).rim).toEqual({ side: 40, below: 40, sea: null })
})

it('grows the same thorns around every village, drawn once', () => {
  const [one, other] = [growWilds(mapOf('crossroads')), growWilds(mapOf('hillside'))]
  expect(other.piece).toBe(one.piece)
  expect(one.piece.width).toBe(PIECE.width)
})
