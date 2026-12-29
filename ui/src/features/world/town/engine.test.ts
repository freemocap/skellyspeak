// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases, type Stroke } from '../../../../tests/fixtures/canvas'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { sequence } from '../../../domain/world/noise'
import { TILE, canStand } from '../../../domain/world/town'
import { standAt, tileAt, type Point } from '../../../domain/world/walker'
import { PERSON } from '../art/people'
import { creeper } from '../art/thorns'
import { NOTHING_COVERED } from '../covered'
import { createTownEngine, type Cast, type Direction, type Target, type TownEngine } from './engine'
import { raiseScenery, type Scenery } from './scenery'
import { sceneryPlan } from './studio'
import { FLOWERING, SINKING, turnFrom, carryOn } from './turning'

// These raise a whole village, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const VIEW = { width: 900, height: 600 }
const [NOON, MIDNIGHT] = [60, -40]
const village = createWorldStandIn({ villages: ['oaxaca-valley'] }).snapshot.villages[0]
const everyone: Cast[] = village.npcs.map(({ id, slotId, look }) => ({ id, slotId, look }))
const keeper = village.npcs.find(npc => npc.role === 'shopkeeper')!
const villager = (id: string): Target => ({ kind: 'villager', id })
const building = (id: string): Target => ({ kind: 'building', id })
const raise = (planned?: { slotId: string; tier: number }) => raiseScenery(sceneryPlan(village, worldCatalog, new Date('2026-07-01T12:00:00Z'), null, planned), async () => {})

let scenery: Scenery
let grown: Scenery
let canvases: ReturnType<typeof recordCanvases>
const square = village.buildings.find(entry => entry.archetypeId === 'plaza')!.slotId
const shop = village.buildings.find(entry => entry.archetypeId === 'shop')!.slotId

beforeAll(async () => { recordCanvases(); [scenery, grown] = await Promise.all([raise(), raise({ slotId: square, tier: 2 })]) })
beforeEach(() => { vi.useFakeTimers(); canvases = recordCanvases() })
afterEach(() => {
  for (const town of running.splice(0)) town.dispose()
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals()
})
const running: TownEngine[] = []

const pass = (seconds: number) => { vi.advanceTimersByTime(seconds * 1000) }
const until = (done: () => boolean) => { for (let turn = 0; turn < 80 && !done(); turn += 1) pass(0.25) }

function open({ still = false, from = 'square', cast = everyone, sun = NOON }: { still?: boolean; from?: 'road' | 'square'; cast?: Cast[]; sun?: number } = {}) {
  const canvas = layOut(document.createElement('canvas'), VIEW)
  const layer = document.createElement('div')
  const events = { near: vi.fn(), reached: vi.fn(), greeting: vi.fn(), walking: vi.fn(), step: vi.fn(), water: vi.fn(), away: vi.fn() }
  const town = createTownEngine({ canvas, layer, events })
  running.push(town)
  town.setStill(still)
  town.setSun(sun)
  town.enter(scenery, cast, from)
  town.setActive(true)
  const zoom = () => Number.parseFloat(layer.style.getPropertyValue('--world-unit'))
  const camera = (): Point => {
    const [x, y] = [...layer.style.transform.matchAll(/(-?[\d.e-]+)px/g)].map(([, value]) => -Number(value) / zoom())
    return { x, y }
  }
  /** The next picture. While nothing goes anywhere, only every second frame has one. */
  const frame = () => { for (let tries = 0; ; tries += 1) { const strokes = canvases.during(canvas, () => { vi.advanceTimersToNextFrame() }); if (strokes.length > 0 || tries > 2) return strokes } }
  const isFigure = ({ kind, part }: Stroke) => kind === 'image' && part.width === PERSON.width && part.height === PERSON.height
  return {
    town, events, canvas, zoom, camera, frame,
    /** Where everybody stands, in world pixels. With nobody cast, that is the learner. */
    figures(): Point[] {
      const drawn = frame().filter(isFigure)
      return drawn.map(({ x, y }) => ({ x: x / zoom() + camera().x + PERSON.anchorX, y: y / zoom() + camera().y + PERSON.anchorY }))
    },
  }
}
type Opened = ReturnType<typeof open>
const learner = (view: Opened): Point => { const all = view.figures(); expect(all).toHaveLength(1); return all[0] }
/** Where somebody stands, and the learner: their names are pinned to the two of them. */
function places({ town, frame, zoom }: Opened, id: string): [Point, Point] {
  const pins = [layOut(document.createElement('div'), PIN), layOut(document.createElement('div'), PIN)]
  town.pin(villager(id), pins[0])
  town.pinHero(pins[1])
  frame()
  const at = pins.map(pin => { const [x, y] = [...pin.style.transform.matchAll(/(-?[\d.e-]+)px/g)].map(([, value]) => Number(value) / zoom()); return { x, y } })
  town.pin(villager(id), null)
  town.pinHero(null)
  return [at[0], at[1]]
}
const PIN = { width: 20, height: 20 }
/** How far down in its picture a bramble that lies across the way touches the ground. */
const LYING = creeper(0).anchor.y
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

describe('arriving in a village', () => {
  it('walks the learner in from the road to the middle of the square', () => {
    const view = open({ from: 'road', cast: [] })
    expect(apart(learner(view), standAt(scenery.map.arrival))).toBeLessThan(TILE)
    pass(8)
    expect(apart(learner(view), standAt({ x: scenery.map.plaza.x, y: scenery.map.plaza.y + 3 }))).toBeLessThan(TILE)
  })

  it('puts them there at once when motion is reduced', () => {
    const view = open({ from: 'road', cast: [], still: true })
    expect(apart(learner(view), standAt({ x: scenery.map.plaza.x, y: scenery.map.plaza.y + 3 }))).toBeLessThan(TILE)
  })

  it('brings everybody who lives there on screen or keeps them at their post', () => {
    const view = open()
    pass(0.5)
    expect(view.figures().length).toBeGreaterThan(1)
  })
})

describe('being behind another page', () => {
  it('keeps its size and its place until it is back', () => {
    const { town, canvas, zoom, camera } = open({ cast: [] })
    pass(1)
    const [size, place] = [zoom(), camera()]
    town.setActive(false)
    layOut(canvas, { width: 0, height: 0 })
    town.resize()
    expect([zoom(), camera()]).toEqual([size, place])
    layOut(canvas, VIEW)
    town.resize()
    town.setActive(true)
    pass(0.1)
    expect([zoom(), camera()]).toEqual([size, place])
  })
})

describe('getting about', () => {
  it('walks up to a villager, who waits for them', () => {
    const { town, events } = open()
    town.approach(villager(keeper.id))
    expect(events.walking).toHaveBeenCalledOnce()
    until(() => events.reached.mock.calls.length > 0)
    pass(1)
    expect(events.reached.mock.calls).toEqual([[villager(keeper.id)]])
    expect(events.near).toHaveBeenLastCalledWith(villager(keeper.id))
  })

  it('stands beside whoever is walked up to rather than behind them, where only a head would show', () => {
    for (const { id } of village.npcs) {
      const view = open()
      view.town.approach(villager(id))
      until(() => view.events.reached.mock.calls.length > 0)
      const [person, hero] = places(view, id)
      expect(hero.y, id).toBeGreaterThan(person.y - TILE / 2)
    }
    // Six walks, picture by picture.
  }, 20_000)

  it('is waited for while a card that was open on the way there closes', () => {
    const { town, events } = open()
    pass(20)
    town.approach(villager(keeper.id))
    town.attend(null)
    until(() => events.reached.mock.calls.length > 0)
    expect(events.reached).toHaveBeenCalledExactlyOnceWith(villager(keeper.id))
  })

  it('walks up to a door', () => {
    const view = open({ cast: [] })
    view.town.approach(building(shop))
    until(() => view.events.reached.mock.calls.length > 0)
    expect(view.events.reached.mock.calls).toEqual([[building(shop)]])
    expect(apart(learner(view), standAt(scenery.map.plots.find(plot => plot.slotId === shop)!.stop))).toBeLessThan(TILE)
  })

  it('is led to whoever receives them, which does not count as having found out how to walk', () => {
    const { town, events } = open()
    town.approach(villager(keeper.id), true)
    until(() => events.reached.mock.calls.length > 0)
    expect(events.reached.mock.calls).toEqual([[villager(keeper.id)]])
    expect(events.walking).not.toHaveBeenCalled()
  })

  it('is heard foot by foot, and not while standing', () => {
    const view = open({ cast: [] })
    view.town.approach(building(shop))
    until(() => view.events.reached.mock.calls.length > 0)
    const walked = view.events.step.mock.calls.map(([on]) => on)
    expect(walked.length).toBeGreaterThan(4)
    for (const on of walked) expect(['grass', 'path', 'plaza', 'sand', 'bridge', 'snow']).toContain(on)
    pass(2)
    expect(view.events.step).toHaveBeenCalledTimes(walked.length)
  })

  it('hears running water once there is some close by', () => {
    const { town, events } = open({ cast: [] })
    pass(1)
    const before = events.water.mock.lastCall?.[0] ?? 0
    town.finish(grown, square)
    pass(1)
    expect(events.water.mock.lastCall?.[0]).toBeGreaterThan(before)
    expect(events.water.mock.lastCall?.[0]).toBeLessThanOrEqual(1)
  })

  it('forgets where it was going once the learner takes over', () => {
    const { town, events } = open()
    town.approach(villager(keeper.id))
    pass(0.3)
    town.press('down', true)
    pass(0.4)
    town.press('down', false)
    pass(8)
    expect(events.reached).not.toHaveBeenCalled()
  })

  it('goes where the ground is pressed', () => {
    const view = open({ cast: [] })
    pass(2)
    const start = learner(view)
    const wanted = { x: start.x + 3 * TILE, y: start.y }
    view.town.walkTo((wanted.x - view.camera().x) * view.zoom(), (wanted.y - view.camera().y) * view.zoom())
    pass(4)
    expect(apart(learner(view), wanted)).toBeLessThan(TILE)
  })

  // Dictation, another window or a shortcut can take the keyboard away before a key is let go.
  it('goes where the ground is pressed even while a key is taken to be down still', () => {
    const view = open({ cast: [] })
    const from = learner(view)
    // Upward leads to a wall sooner or later, and there they stood, whatever was pressed.
    view.town.press('up', true)
    pass(20)
    const against = learner(view)
    expect(against.y).toBeLessThan(from.y)
    view.town.walkTo(VIEW.width / 2, VIEW.height / 2 + 150)
    pass(4)
    expect(learner(view).y).toBeGreaterThan(against.y + TILE)
    view.town.press('up', true)
    view.town.approach(building(shop))
    until(() => view.events.reached.mock.calls.length > 0)
    expect(view.events.reached).toHaveBeenCalledExactlyOnceWith(building(shop))
  })

  it('never goes through a wall or into the water, however the keys are mashed', () => {
    const view = open({ cast: [] })
    const random = sequence(12)
    const ways: Direction[] = ['up', 'down', 'left', 'right']
    for (let turn = 0; turn < 90; turn += 1) {
      const way = ways[Math.floor(random() * 4)]
      view.town.press(way, random() > 0.35)
      pass(0.3)
      const at = tileAt(learner(view))
      expect(canStand(scenery.roam, at.x, at.y), `after ${turn} presses, at ${at.x},${at.y}`).toBe(true)
    }
  })

  it('says once what is within reach, and once when it is left behind', () => {
    const { town, events } = open({ cast: [] })
    town.approach(building(shop))
    until(() => events.reached.mock.calls.length > 0)
    pass(1)
    expect(events.near.mock.calls.filter(([target]) => target?.id === shop)).toHaveLength(1)
    town.press('down', true)
    pass(1.5)
    expect(events.near).toHaveBeenLastCalledWith(null)
  })

  it('does what is within reach when asked to', () => {
    const { town, events } = open({ cast: [] })
    town.approach(building(shop))
    until(() => events.reached.mock.calls.length > 0)
    pass(1)
    events.reached.mockClear()
    town.interact()
    pass(1)
    expect(events.reached).toHaveBeenCalledWith(building(shop))
  })

  it('is greeted by whoever they come close to, who finishes speaking a moment later', () => {
    const { town, events } = open()
    town.approach(building(shop))
    until(() => events.greeting.mock.calls.length > 0)
    expect(events.greeting.mock.calls).toEqual([[expect.any(String)]])
    until(() => events.greeting.mock.lastCall?.[0] === null)
    expect(events.greeting).toHaveBeenLastCalledWith(null)
  })
})

describe('a conversation', () => {
  const host = everyone.filter(entry => entry.id === keeper.id)
  const joined = (still = false) => {
    const view = open({ cast: host, still })
    view.town.join(villager(keeper.id))
    pass(14)
    return view
  }

  it('has the learner walk up to them, and nothing opens there', () => {
    const { events } = joined()
    expect(events.near).toHaveBeenLastCalledWith(villager(keeper.id))
    expect(events.reached).not.toHaveBeenCalled()
  })

  it('keeps both of them in what its window leaves free, wherever they stand', () => {
    const view = joined()
    for (const covered of [{ ...NOTHING_COVERED, right: 460 }, { ...NOTHING_COVERED, left: 460 }, { ...NOTHING_COVERED, bottom: 400 }]) {
      view.town.attend(villager(keeper.id), covered)
      pass(3)
      const both = view.figures()
      expect(both).toHaveLength(2)
      for (const at of both) {
        const [x, y] = [(at.x - view.camera().x) * view.zoom(), (at.y - view.camera().y) * view.zoom()]
        expect(x).toBeGreaterThan(covered.left); expect(x).toBeLessThan(VIEW.width - covered.right)
        expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(VIEW.height - covered.bottom)
      }
    }
  })

  it('is not followed by a hello from whoever it was with', () => {
    const { town, events } = open()
    town.join(villager(keeper.id))
    town.attend(villager(keeper.id))
    pass(6)
    events.greeting.mockClear()
    town.attend(null)
    pass(8)
    expect(events.greeting).not.toHaveBeenCalledWith(keeper.id)
  })

  it('is not walked away from by a key meant for the message being written', () => {
    const view = joined()
    view.town.attend(villager(keeper.id))
    pass(1)
    const before = view.figures()
    view.town.press('left', true)
    pass(1)
    expect(view.figures()).toEqual(before)
  })

  it('has whoever is speaking move with it, unless motion is reduced', () => {
    const heights = (view: Opened) => { const seen = new Set<number>(); for (let turn = 0; turn < 30; turn += 1) for (const { y } of view.figures()) seen.add(Math.round(y * 100)); return seen.size }
    const view = joined()
    const quiet = heights(view)
    view.town.speak(keeper.id)
    expect(heights(view)).toBeGreaterThan(quiet)
    view.town.speak(null)
    expect(heights(view)).toBe(quiet)
    const still = joined(true)
    const before = heights(still)
    still.town.speak('hero')
    expect(heights(still)).toBe(before)
  })
})

describe('the camera', () => {
  /** Where something in the village is on the screen, in CSS pixels. */
  const onScreen = (view: Opened, at: Point) => ({ x: (at.x - view.camera().x) * view.zoom(), y: (at.y - view.camera().y) * view.zoom() })
  const middle = { x: VIEW.width / 2, y: VIEW.height / 2 }

  it('has the learner in the middle of the screen, also at the edge of the village', () => {
    const view = open({ cast: [] })
    pass(1)
    expect(apart(onScreen(view, learner(view)), middle)).toBeLessThan(14 * view.zoom())
    const { x, y } = scenery.map.arrival
    const edge = standAt({ x, y })
    expect(edge.y).toBeGreaterThan(scenery.map.height * TILE - 2 * TILE)
    view.town.walkTo((edge.x - view.camera().x) * view.zoom(), (edge.y - view.camera().y) * view.zoom())
    pass(9)
    expect(apart(learner(view), edge)).toBeLessThan(TILE)
    expect(apart(onScreen(view, learner(view)), middle)).toBeLessThan(14 * view.zoom())
  })
  const door = (slotId: string) => standAt(scenery.map.plots.find(plot => plot.slotId === slotId)!.stop)

  it.each([
    ['beside a panel on the right', { ...NOTHING_COVERED, right: 380 }],
    ['beside a panel on the left', { ...NOTHING_COVERED, left: 380 }],
    ['above a tray', { ...NOTHING_COVERED, bottom: 330 }],
  ])('keeps what is being looked at in sight %s', (_, covered) => {
    const view = open({ cast: [] })
    for (const slotId of village.buildings.map(entry => entry.slotId)) {
      view.town.attend(building(slotId), covered)
      pass(2.5)
      const { x, y } = onScreen(view, door(slotId))
      expect(x, slotId).toBeGreaterThan(covered.left)
      expect(x, slotId).toBeLessThan(VIEW.width - covered.right)
      expect(y, slotId).toBeGreaterThan(0)
      expect(y, slotId).toBeLessThan(VIEW.height - covered.bottom)
    }
  })

  it('goes back to the learner when the panel closes', () => {
    const view = open({ cast: [] })
    pass(1)
    const before = view.camera()
    view.town.attend(building(shop), { ...NOTHING_COVERED, right: 380 })
    pass(3)
    expect(apart(view.camera(), before)).toBeGreaterThan(TILE)
    view.town.attend(null)
    pass(3)
    expect(apart(view.camera(), before)).toBeLessThan(1)
  })

  it('jumps instead of gliding when motion is reduced', () => {
    const view = open({ cast: [], still: true })
    view.town.attend(building(shop), { ...NOTHING_COVERED, right: 380 })
    view.frame()
    const there = view.camera()
    pass(3)
    expect(view.camera()).toEqual(there)
  })
})

describe('looking around', () => {
  /** Close up and far off to one side, where the learner is out of sight. */
  const elsewhere = (view: Opened) => {
    pass(1)
    for (let turn = 0; turn < 3; turn += 1) view.town.zoom(true, 450, 300)
    for (let turn = 0; turn < 40; turn += 1) view.town.drag(-80, -80)
    pass(0.2)
  }
  it('can have any corner of the village in the middle of the screen, and nothing past it', () => {
    const view = open({ cast: [] })
    pass(1)
    const centre = () => ({ x: view.camera().x + VIEW.width / 2 / view.zoom(), y: view.camera().y + VIEW.height / 2 / view.zoom() })
    const [width, height] = [scenery.map.width * TILE, scenery.map.height * TILE]
    for (const [across, down, x, y] of [[-1, -1, width, height], [1, 1, 0, 0], [-1, 1, width, 0], [1, -1, 0, height]]) {
      for (let turn = 0; turn < 60; turn += 1) view.town.drag(across * 80, down * 80)
      pass(0.1)
      expect(apart(centre(), { x, y })).toBeLessThan(1)
    }
  })

  it('moves the view with the hand and leaves the learner where they are', () => {
    const view = open({ cast: [] })
    pass(1)
    const [before, stands] = [view.camera(), learner(view)]
    view.town.drag(120, 60)
    pass(0.1)
    expect(view.camera().x).toBeCloseTo(before.x - 120 / view.zoom(), 0)
    expect(view.camera().y).toBeCloseTo(before.y - 60 / view.zoom(), 0)
    expect(apart(learner(view), stands)).toBeLessThan(1)
    pass(4)
    expect(view.camera().x).toBeCloseTo(before.x - 120 / view.zoom(), 0)
    expect(view.events.walking).not.toHaveBeenCalled()
  })

  it('says when the learner is out of sight, and goes back to them', () => {
    const view = open({ cast: [] })
    elsewhere(view)
    expect(view.events.away).toHaveBeenLastCalledWith(true)
    view.town.lookBack()
    pass(3)
    expect(view.events.away).toHaveBeenLastCalledWith(false)
    expect(learner(view).x - view.camera().x).toBeGreaterThan(0)
  })

  it.each([['press on the ground', (town: TownEngine) => town.walkTo(500, 300)], ['key', (town: TownEngine) => town.press('left', true)], ['walk to somebody', (town: TownEngine) => town.approach(building(shop))]])('ends with a %s', (_, act) => {
    const view = open({ cast: [] })
    elsewhere(view)
    expect(view.events.away).toHaveBeenLastCalledWith(true)
    act(view.town)
    pass(3)
    expect(view.events.away).toHaveBeenLastCalledWith(false)
  })

  it('comes closer to what the pointer is on, in whole pixels, and goes back', () => {
    const view = open({ cast: [] })
    pass(1)
    const far = view.zoom()
    const under = () => ({ x: view.camera().x + 300 / view.zoom(), y: view.camera().y + 200 / view.zoom() })
    const before = under()
    view.town.zoom(true, 300, 200)
    // It gets there in a moment, without a jump.
    pass(0.05)
    expect(view.zoom()).toBeGreaterThan(far)
    expect(view.zoom()).toBeLessThan(far + 1)
    expect(apart(under(), before)).toBeLessThan(2)
    pass(1)
    expect(view.zoom()).toBe(far + 1)
    expect(apart(under(), before)).toBeLessThan(2)
    for (let turn = 0; turn < 9; turn += 1) view.town.zoom(true, 300, 200)
    pass(1)
    expect(view.zoom()).toBe(far + 3)
    for (let turn = 0; turn < 3; turn += 1) view.town.zoom(false, 300, 200)
    pass(1)
    expect(view.zoom()).toBe(far)
    // And farther off than usual, for a look at all of it.
    for (let turn = 0; turn < 9; turn += 1) view.town.zoom(false, 300, 200)
    pass(1)
    expect(view.zoom()).toBeLessThan(far)
    expect(Number.isInteger(view.zoom())).toBe(true)
    expect(VIEW.width / view.zoom()).toBeGreaterThan(scenery.map.width * TILE)
  })

  it('follows two fingers by any amount, and rests on whole pixels when they let go', () => {
    const view = open({ cast: [] })
    pass(1)
    const usual = view.zoom()
    const under = () => ({ x: view.camera().x + 500 / view.zoom(), y: view.camera().y + 250 / view.zoom() })
    const before = under()
    for (let move = 0; move < 10; move += 1) { view.town.pinch(1.035, 500, 250); pass(1 / 60) }
    expect(view.zoom()).toBeCloseTo(usual * 1.035 ** 10, 3)
    expect(apart(under(), before)).toBeLessThan(1)
    pass(1)
    expect(view.zoom()).toBeCloseTo(usual * 1.035 ** 10, 3)
    view.town.letGo()
    pass(1)
    expect(view.zoom()).toBe(Math.round(usual * 1.035 ** 10))
    // They can stretch it past the closest and the farthest, and it comes back.
    for (const [by, least, most] of [[1.2, usual + 3, usual + 4], [0.8, 0, usual]]) {
      for (let move = 0; move < 30; move += 1) view.town.pinch(by, 500, 250)
      pass(0.1)
      expect(view.zoom()).toBeGreaterThan(least)
      expect(view.zoom()).toBeLessThan(most)
      view.town.letGo()
      pass(1)
      expect(Number.isInteger(view.zoom())).toBe(true)
    }
  })

  it('runs on a little when it is let go of in the middle of a move', () => {
    const view = open({ cast: [] })
    pass(1)
    view.town.drag(-10, 0)
    pass(0.02)
    const { x, y } = view.camera()
    view.town.fling(-600, 0)
    pass(0.1)
    const soon = view.camera().x
    expect(soon).toBeGreaterThan(x + 10)
    pass(2)
    const there = view.camera().x
    expect(there).toBeGreaterThan(soon)
    expect(there - x).toBeLessThan(600 / view.zoom() / 3)
    expect(view.camera().y).toBeCloseTo(y, 1)
    pass(1)
    expect(view.camera().x).toBe(there)
    // Taking hold of it again stops it at once.
    view.town.fling(-600, 0)
    pass(0.05)
    view.town.drag(0, 0)
    const held = view.camera().x
    pass(1)
    expect(view.camera().x).toBeCloseTo(held, 0)
  })

  it('goes nowhere by itself when motion is reduced', () => {
    const view = open({ cast: [], still: true })
    pass(0.1)
    view.town.drag(-10, 0)
    view.town.fling(-600, 0)
    pass(0.1)
    const there = view.camera()
    pass(1)
    expect(view.camera()).toEqual(there)
    const usual = view.zoom()
    view.town.zoom(true, 300, 200)
    view.frame()
    expect(view.zoom()).toBe(usual + 1)
  })
})

describe('coins', () => {
  const purse = new DOMRect(800, 10, 60, 30)
  const flying = (view: Opened) => view.frame().filter(({ kind, art, y }) => kind === 'image' && art !== null && art.width < 20 && art.width === art.height && y < VIEW.height && art.width > 6)

  it('fly to the purse one after another and each lands once', () => {
    const { town } = open({ cast: [] })
    const landed = vi.fn()
    town.coins('hero', purse, 5, landed)
    pass(0.5)
    expect(landed).not.toHaveBeenCalled()
    pass(0.4)
    expect(landed).toHaveBeenCalledTimes(1)
    pass(2)
    expect(landed).toHaveBeenCalledTimes(5)
  })

  it('wait while the village is off screen, and fly once it is looked at again', () => {
    const view = open({ cast: [] })
    const landed = vi.fn()
    view.town.setActive(false)
    view.town.coins('hero', purse, 3, landed)
    pass(10)
    expect(landed).not.toHaveBeenCalled()
    view.town.setActive(true)
    pass(0.3)
    expect(flying(view).length).toBeGreaterThan(0)
    pass(2)
    expect(landed).toHaveBeenCalledTimes(3)
  })

  it('are counted even when the learner leaves before they land', () => {
    const { town } = open({ cast: [] })
    const landed = vi.fn()
    town.coins('hero', purse, 4, landed)
    pass(0.2)
    town.enter(grown, [], 'square')
    expect(landed).toHaveBeenCalledTimes(4)
    pass(3)
    expect(landed).toHaveBeenCalledTimes(4)
  })

  it('are counted at once when motion is reduced', () => {
    const { town } = open({ cast: [], still: true })
    const landed = vi.fn()
    town.coins('hero', purse, 6, landed)
    expect(landed).toHaveBeenCalledTimes(6)
  })
})

describe('building', () => {
  it('moves the learner out of the way of what now stands where they stood', () => {
    // The fountain is wider than the well it replaces.
    const { plaza } = scenery.map
    const spot = { x: plaza.x + 2, y: plaza.y }
    expect(canStand(scenery.map, spot.x, spot.y)).toBe(true)
    expect(canStand(grown.map, spot.x, spot.y)).toBe(false)
    const view = open({ cast: [] })
    pass(1)
    const at = standAt(spot)
    view.town.walkTo((at.x - view.camera().x) * view.zoom(), (at.y - view.camera().y) * view.zoom())
    pass(6)
    expect(tileAt(learner(view))).toEqual(spot)
    view.town.work(square)
    pass(1)
    view.town.finish(grown, square)
    const now = tileAt(learner(view))
    expect(canStand(grown.map, now.x, now.y)).toBe(true)
  })

  it('raises dust while the work goes on, and none when motion is reduced', () => {
    const marks = (still: boolean) => {
      const view = open({ cast: [], still })
      pass(0.5)
      const before = view.frame().length
      view.town.work(shop)
      pass(1)
      return view.frame().length - before
    }
    expect(marks(false)).toBeGreaterThan(3)
    expect(marks(true)).toBe(0)
  })
})

describe('what is drawn', () => {
  it('keeps every art pixel a whole number of screen pixels wide', () => {
    const view = open()
    view.town.point(villager(keeper.id))
    view.town.press('left', true)
    for (let turn = 0; turn < 12; turn += 1) {
      pass(0.35)
      for (const { kind, part, width, height, x, y } of view.frame()) {
        expect([x, y].every(Number.isInteger)).toBe(true)
        if (kind === 'image') expect([width / part.width, height / part.height]).toEqual([expect.closeTo(Math.round(width / part.width), 6), expect.closeTo(Math.round(height / part.height), 6)])
      }
    }
  })

  it('dims the view and lights the lamps at night, and does neither by day', () => {
    const shaded = (sun: number) => open({ sun }).frame().filter(stroke => stroke.blend === 'multiply')
    expect(shaded(NOON)).toHaveLength(0)
    expect(shaded(MIDNIGHT)).toHaveLength(1)
  })

  it('stands perfectly still when motion is reduced', () => {
    const view = open({ cast: [], still: true })
    pass(1)
    const picture = () => view.frame().map(({ x, y, width, height, part, alpha }) => [x, y, width, height, part.x, part.y, alpha])
    const first = picture()
    pass(2.3)
    expect(picture()).toEqual(first)
  })

  it('asks for no frames while it is off screen, hidden, unfocused or gone', () => {
    const view = open()
    pass(1)
    view.town.setActive(false)
    expect(vi.getTimerCount()).toBe(0)
    view.town.setActive(true)
    expect(vi.getTimerCount()).toBe(1)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(0)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(1)
    window.dispatchEvent(new Event('blur'))
    expect(vi.getTimerCount()).toBe(0)
    window.dispatchEvent(new Event('focus'))
    expect(vi.getTimerCount()).toBe(1)
    // A press only ever comes to a window in front, also where nobody says that it is there again.
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pointerdown'))
    expect(vi.getTimerCount()).toBe(1)
    view.town.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('brambles', () => {
  const sleeping = createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { plaza: 0, shop: 0, home: 0 } }).snapshot.villages[0]
  const at = new Date('2026-07-01T12:00:00Z')
  let asleep: Scenery
  beforeAll(async () => { asleep = await raiseScenery(sceneryPlan(sleeping, worldCatalog, at, null), async () => {}) })
  const guide = village.npcs.find(npc => npc.role === 'guide')!
  const greeter = village.npcs.find(npc => npc.slotId === square)!
  const calling: Cast = { id: greeter.id, slotId: square, look: greeter.look }
  const somebody: Cast = { id: keeper.id, slotId: shop, look: keeper.look }
  /** A sleeping village with its guide, somebody stuck on the square, and the shopkeeper farther in. */
  const enter = (still = false) => {
    const view = open({ cast: [], still })
    view.town.enter(asleep, [{ id: guide.id, slotId: guide.slotId, look: guide.look }], 'square')
    view.town.setStuck([calling, somebody])
    pass(0.1)
    return view
  }

  it('hold nothing that is only bones: the learner walks up to anybody at any time, however far in', () => {
    expect(asleep.map.blocked[asleep.map.plaza.y * asleep.map.width + asleep.map.plaza.x]).toBe(1)
    for (const { id } of [somebody, calling]) {
      const view = enter()
      view.town.approach(villager(id))
      until(() => view.events.reached.mock.calls.length > 0)
      expect(view.events.reached).toHaveBeenCalledExactlyOnceWith(villager(id))
      expect(view.events.near).toHaveBeenLastCalledWith(villager(id))
      const [person, me] = places(view, id)
      expect(apart(person, me)).toBeLessThan(3 * TILE)
      // One hears that it is not grass.
      expect(view.events.step.mock.calls.flat()).toContain('bramble')
    }
  })

  it('leave houses standing and recognizable, but dark', () => {
    const house = asleep.things.find(thing => thing.key === `plot-${shop}`)!
    expect([house.glow, house.light, house.smoke]).toEqual([null, 0, null])
    expect(asleep.things.some(thing => thing.flowering !== null)).toBe(true)
    expect(scenery.things.find(thing => thing.key === `plot-${shop}`)!.light).toBeGreaterThan(0)
  })

  it('are behind whoever stands in front of them, wherever stems lie across the way', async () => {
    // On the coast some lie across the pier, nearer to the viewer than anybody can stand.
    const coast = createWorldStandIn({ villages: ['andalusia-coast'], asleep: true }).snapshot.villages[0]
    const quay = await raiseScenery(sceneryPlan(coast, worldCatalog, at, null), async () => {})
    expect(quay.things.some(thing => thing.anchor.y === LYING && thing.flowering)).toBe(true)
    const view = open({ cast: [] })
    view.town.enter(quay, [], 'square')
    const host = coast.npcs.find(npc => npc.templateNpcId === 'greeter-neighbor')!
    view.town.setStuck([{ id: host.id, slotId: host.slotId, look: host.look }])
    view.town.approach(villager(host.id))
    until(() => view.events.reached.mock.calls.length > 0)
    view.town.setStuck([])
    pass(1)
    const me = learner(view)
    const strokes = view.frame()
    const [eye, zoom] = [view.camera(), view.zoom()]
    const mine = strokes.findIndex(({ kind, part }) => kind === 'image' && part.width === PERSON.width && part.height === PERSON.height)
    const beside = quay.things.filter(thing => thing.y < me.y && thing.y > me.y - 60 && Math.abs(thing.x - me.x) < 60 && thing.box.height > 0)
    expect(beside.length).toBeGreaterThan(1)
    for (const thing of beside) {
      const drawn = strokes.findIndex(stroke => stroke.art === thing.frames[0] && Math.abs(stroke.x - (thing.x - thing.anchor.x - eye.x) * zoom) < zoom && Math.abs(stroke.y - (thing.y - thing.anchor.y - eye.y) * zoom) < zoom)
      expect(drawn, thing.key).toBeLessThan(mine)
    }
  })

  it('stay where they are when the learner walks behind them, who is seen through a hole in them', () => {
    // A bramble with ground behind it, near enough to walk to from where they come in.
    const spots = asleep.brambles.filter(thing => thing.anchor.y !== LYING).flatMap(thing => {
      const tile = tileAt({ x: thing.x, y: thing.y - TILE })
      const at = standAt(tile)
      return canStand(asleep.roam, tile.x, tile.y) && at.y <= thing.y && apart(at, standAt(asleep.entry)) < 150 ? [{ thing, at }] : []
    }).slice(0, 4)
    expect(spots.length).toBeGreaterThan(0)
    for (const { thing, at } of spots) {
      const view = open({ cast: [] })
      view.town.enter(asleep, [], 'square')
      const seen = () => { const [eye, zoom] = [view.camera(), view.zoom()]; return view.frame().filter(stroke => stroke.art === thing.frames[0] && Math.abs(stroke.x - (thing.x - thing.anchor.x - eye.x) * zoom) < zoom && Math.abs(stroke.y - (thing.y - thing.anchor.y - eye.y) * zoom) < zoom).map(({ alpha }) => alpha) }
      pass(0.5)
      view.town.walkTo((at.x - view.camera().x) * view.zoom(), (at.y - view.camera().y) * view.zoom())
      pass(8)
      expect(apart(learner(view), at)).toBeLessThan(3)
      // Whole everywhere but around the learner, where only a hint of it is left.
      expect(seen(), `the one at ${thing.x} ${thing.y}`).toEqual([1, expect.closeTo(0.2, 2)])
      view.town.enter(asleep, [], 'road')
      pass(0.1)
      expect(seen().every(alpha => alpha === 1)).toBe(true)
    }
  })

  it('take a drop from whoever understood, and say when it has landed', () => {
    const { town } = enter()
    const landed = vi.fn()
    town.pour(square, villager(guide.id), landed)
    pass(0.7)
    expect(landed).not.toHaveBeenCalled()
    pass(0.5)
    expect(landed).toHaveBeenCalledOnce()
    const still = vi.fn()
    enter(true).town.pour(square, 'hero', still)
    expect(still).toHaveBeenCalledOnce()
  })

  it('let go of one patch and keep the rest, with whoever is stuck still in them', async () => {
    const further = await raiseScenery(sceneryPlan({ ...sleeping, buildings: sleeping.buildings.map(place => place.slotId === square ? { ...place, cleared: 3 } : place) }, worldCatalog, at, null), async () => {})
    const view = enter()
    const before = view.figures().length
    const brambles = (from: Scenery) => from.things.filter(thing => thing.flowering).length
    expect(brambles(further)).toBeLessThan(brambles(asleep))
    view.town.open(further, square)
    view.town.setStuck([calling, somebody])
    pass(6)
    expect(view.figures()).toHaveLength(before)
    view.town.approach(villager(greeter.id))
    until(() => view.events.reached.mock.calls.length > 0)
    expect(view.events.reached).toHaveBeenCalledExactlyOnceWith(villager(greeter.id))
  })

  it('flower where the drops fell first, let go, and are gone at the end', () => {
    const from = standAt(asleep.map.plots.find(plot => plot.slotId === square)!.stop)
    const turn = turnFrom(asleep, scenery, from)
    const gone = turn.things.filter(({ was, is }) => was?.flowering && !is)
    expect(gone.length).toBeGreaterThan(30)
    const [first, last] = [gone.reduce((a, b) => a.at < b.at ? a : b), gone.reduce((a, b) => a.at > b.at ? a : b)]
    expect(apart(first, from)).toBeLessThan(apart(last, from))
    expect(turn.ends).toBeGreaterThanOrEqual(last.at + FLOWERING + SINKING)
    const reached = new Set<unknown>()
    for (let steps = 0; steps * 0.05 < turn.ends + 0.1; steps += 1) for (const one of carryOn(turn, 0.05)) { expect(reached.has(one)).toBe(false); reached.add(one) }
    expect(reached.size).toBe(turn.things.length)
  })

  it('hold on to whoever is behind them until they are reached', () => {
    const view = enter()
    const before = view.figures().length
    view.town.open(scenery, square)
    view.town.setCast([{ id: guide.id, slotId: guide.slotId, look: guide.look }, { id: keeper.id, slotId: shop, look: keeper.look }], [])
    pass(0.05)
    // Seen once, not twice: among the brambles until the change has reached them.
    expect(view.figures().length).toBeLessThanOrEqual(before)
    pass(6)
    view.town.approach(villager(keeper.id))
    until(() => view.events.reached.mock.calls.length > 0)
    expect(view.events.reached).toHaveBeenLastCalledWith(villager(keeper.id))
  })

  it('are simply gone when motion is reduced', () => {
    const view = enter(true)
    view.town.open(scenery, square)
    view.town.setCast(everyone, [])
    expect(view.figures().length).toBeGreaterThan(1)
  })
})
