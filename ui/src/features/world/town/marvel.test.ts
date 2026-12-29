// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import type { Point } from '../../../domain/world/walker'
import { createTownEngine, type TownEngine } from './engine'
import { raiseScenery, type Scenery } from './scenery'
import { sceneryPlan } from './studio'

/** The way into a city that the whole world knows by one building. */

const VIEW = { width: 900, height: 600 }
const cityOf = (placeId: string) => { const world = createWorldStandIn(); world.answer('enter_place', { input: { placeId } }); return world.snapshot.villages[0] }
const paris = cityOf('city-paris')
const NOW = new Date('2026-07-01T12:00:00Z')

let scenery: Scenery
beforeAll(async () => { recordCanvases(); scenery = await raiseScenery(sceneryPlan(paris, worldCatalog, NOW, null), async () => {}) })
beforeEach(() => { vi.useFakeTimers(); recordCanvases() })
const running: TownEngine[] = []
afterEach(() => { for (const town of running.splice(0)) town.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const pass = (seconds: number) => { vi.advanceTimersByTime(seconds * 1000) }

function arrive({ still = false, from = 'road' as const }: { still?: boolean; from?: 'road' | 'square' } = {}) {
  const canvas = layOut(document.createElement('canvas'), VIEW), layer = document.createElement('div')
  const events = { near: vi.fn(), reached: vi.fn(), greeting: vi.fn(), walking: vi.fn(), step: vi.fn(), water: vi.fn(), away: vi.fn() }
  const town = createTownEngine({ canvas, layer, events })
  running.push(town)
  town.setStill(still)
  town.enter(scenery, [], from)
  town.setActive(true)
  pass(0.05)
  const zoom = () => Number.parseFloat(layer.style.getPropertyValue('--world-unit'))
  const seen = ({ x, y }: Point) => { const [left, top] = [...layer.style.transform.matchAll(/(-?[\d.e-]+)px/g)].map(([, value]) => -Number(value) / zoom()); return x > left && y > top && x < left + VIEW.width / zoom() && y < top + VIEW.height / zoom() }
  const tower = scenery.grand!, top = { x: tower.x, y: tower.y + tower.box.top + 4 }
  return { town, events, layer, seesTower: () => seen(top) && seen(tower), seesArrival: () => seen({ x: scenery.map.arrival.x * 16, y: scenery.map.arrival.y * 16 - 24 }) }
}

it('stands in its city, and in no other', () => {
  expect(scenery.things.map(({ key }) => key)).toContain('famous-eiffel')
  expect(sceneryPlan(cityOf('city-lyon'), worldCatalog, NOW, null).famous).toBeUndefined()
})

it('is what somebody who comes in looks at first, and then the view comes home to them', () => {
  const { layer, seesTower, seesArrival } = arrive()
  expect(seesTower()).toBe(true)
  expect(layer.style.visibility).toBe('hidden')
  pass(4)
  expect(seesTower()).toBe(false)
  expect(seesArrival()).toBe(true)
  expect(layer.style.visibility).toBe('')
})

it('keeps nobody from setting off at once', () => {
  const { town, events, seesArrival } = arrive()
  town.press('left', true)
  pass(1)
  expect(events.walking).toHaveBeenCalled()
  town.press('left', false)
  expect(seesArrival()).toBe(true)
})

it('lets the guide wait until it has been seen', () => {
  const { town, events } = arrive()
  const { slotId } = scenery.map.plots.find(({ archetypeId }) => archetypeId === 'welcome')!
  town.approach({ kind: 'building', id: slotId }, true)
  pass(0.8)
  expect(events.reached).not.toHaveBeenCalled()
  pass(6)
  expect(events.reached).toHaveBeenCalledWith({ kind: 'building', id: slotId })
})

it('is not shown off to somebody who wants no motion, or who only comes out of a door', () => {
  expect(arrive({ still: true }).seesTower()).toBe(false)
  expect(arrive({ from: 'square' }).layer.style.visibility).toBe('')
})
