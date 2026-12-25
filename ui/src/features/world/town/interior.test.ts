// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { DOORWAY } from '../../../domain/world/interior'
import { TILE } from '../../../domain/world/town'
import { standAt, type Point } from '../../../domain/world/walker'
import { createTownEngine, type Target, type TownEngine } from './engine'
import { raiseRoom, roomKey, roomPlan } from './interior'
import { raiseScenery } from './scenery'
import { sceneryPlan } from './studio'

const NOW = new Date('2026-07-01T12:00:00Z')
const KEEPER = 'village-1:shopkeeper'
/** The shop, after so many visits behind its counter. */
const plan = (wishes: Record<string, string> = {}, visits = 0) => {
  const world = createWorldStandIn({ villages: ['oaxaca-valley'], wishes })
  for (let visit = 0; visit < visits; visit += 1) {
    world.answer('open_npc_conversation', { villageId: 'village-1', npcId: KEEPER, inside: true })
    for (let said = 0; said < worldCatalog.behavioralShaping.visits.replies; said += 1) world.understand(KEEPER)
  }
  const [village] = world.snapshot.villages
  const place = village.buildings.find(entry => entry.archetypeId === 'shop')!
  const keeper = village.npcs.find(npc => npc.id === KEEPER)!
  return { village, place, keeper, room: roomPlan('shop', place, village, worldCatalog, keeper, NOW) }
}
const running: TownEngine[] = []
beforeEach(() => { vi.useFakeTimers(); recordCanvases() })
afterEach(() => { for (const town of running.splice(0)) town.dispose(); vi.useRealTimers(); vi.restoreAllMocks() })
const pass = (seconds: number) => { vi.advanceTimersByTime(seconds * 1000) }

function open() {
  const { village, keeper, place, room } = plan()
  const layer = document.createElement('div')
  const events = { near: vi.fn(), reached: vi.fn<(target: Target) => void>(), greeting: vi.fn(), walking: vi.fn(), step: vi.fn(), water: vi.fn(), away: vi.fn() }
  const town = createTownEngine({ canvas: layOut(document.createElement('canvas'), { width: 900, height: 600 }), layer, events })
  running.push(town)
  const scenery = raiseRoom(room, village, worldCatalog)
  const cast = [{ id: keeper.id, slotId: keeper.slotId, look: keeper.look }]
  town.enter(scenery, cast, 'road')
  town.setActive(true)
  /** Where somebody is, by what is pinned to them. */
  const at = (pin: (element: HTMLElement | null) => void): Point => {
    const element = layOut(document.createElement('div'), { width: 20, height: 20 })
    pin(element)
    vi.advanceTimersToNextFrame()
    const zoom = Number.parseFloat(layer.style.getPropertyValue('--world-unit'))
    const [x, y] = [...element.style.transform.matchAll(/(-?[\d.e-]+)px/g)].map(([, value]) => Number(value) / zoom)
    pin(null)
    return { x, y }
  }
  return { village, place, keeper, cast, town, events, scenery, hero: () => at(town.pinHero), host: () => at(element => town.pin({ kind: 'villager', id: keeper.id }, element)) }
}
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

describe('a room', () => {
  it('is walked into through its door, and whoever works there stays at the counter', () => {
    const { scenery, hero, host } = open()
    expect(apart(hero(), standAt(scenery.map.arrival))).toBeLessThan(TILE)
    pass(4)
    expect(apart(hero(), standAt(scenery.entry))).toBeLessThan(TILE)
    const stands = standAt(scenery.indoors!.keeper)
    expect(apart(host(), stands)).toBeLessThan(TILE)
    pass(40)
    expect(apart(host(), stands)).toBeLessThan(TILE)
  })

  it('has everything in it within reach, and them on the other side of the counter', () => {
    const { town, events, scenery, keeper, hero } = open()
    for (const { slotId, stop } of scenery.map.plots) {
      town.approach({ kind: 'building', id: slotId })
      pass(6)
      expect(events.reached).toHaveBeenLastCalledWith({ kind: 'building', id: slotId })
      expect(apart(hero(), standAt(stop)), slotId).toBeLessThan(2)
    }
    town.approach({ kind: 'villager', id: keeper.id })
    pass(6)
    expect(events.reached).toHaveBeenLastCalledWith({ kind: 'villager', id: keeper.id })
    expect(apart(hero(), standAt(scenery.indoors!.meet))).toBeLessThan(2)
  })

  it('is left through the door as well, which comes out in front of the building', async () => {
    const { town, events, village, place, cast, hero } = open()
    town.approach({ kind: 'building', id: DOORWAY })
    pass(6)
    expect(events.reached).toHaveBeenLastCalledWith({ kind: 'building', id: DOORWAY })
    const outside = await raiseScenery(sceneryPlan(village, worldCatalog, NOW), async () => {})
    town.enter(outside, cast, { slotId: place.slotId })
    expect(apart(hero(), standAt(outside.map.plots.find(plot => plot.slotId === place.slotId)!.stop))).toBeLessThan(TILE)
  })

  it('changes with what has been decided and with what they are busy with, and with nothing else', () => {
    const { room } = plan()
    expect(roomKey(plan().room)).toBe(roomKey(room))
    expect(roomKey(plan({ awning: 'red' }).room)).not.toBe(roomKey(room))
    // After the first talk at the counter a box has come, whatever still has to be decided outside.
    const later = plan({}, 1)
    expect(later.keeper.room!.shows).toEqual(['box'])
    expect(roomKey(later.room)).not.toBe(roomKey(room))
    expect([...raiseRoom(later.room, later.village, worldCatalog).signs.keys()]).toContain('box')
  })
})

describe('the café', () => {
  const [village] = createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { cafe: 1 } }).snapshot.villages
  const place = village.buildings.find(entry => entry.archetypeId === 'cafe')!
  const barista = village.npcs.find(npc => npc.slotId === place.slotId)!
  const room = (served: string[] = [], now = NOW) => roomPlan('cafe', place, village, worldCatalog, barista, now, served)

  it('has its guests among the things that can be walked up to', () => {
    expect(room().guests).toHaveLength(4)
    expect([...raiseRoom(room(), village, worldCatalog).signs.keys()]).toEqual(expect.arrayContaining(['guest-0', 'guest-1', 'guest-2', 'guest-3']))
    expect(roomPlan('shop', place, village, worldCatalog, barista, NOW).guests).toEqual([])
  })

  it('has what was ordered on the counter', () => {
    const things = (served: string[]) => raiseRoom(room(served), village, worldCatalog).things.length
    expect(roomKey(room(['coffee']))).not.toBe(roomKey(room()))
    expect(things(['coffee'])).toBe(things([]) + 1)
  })
})
