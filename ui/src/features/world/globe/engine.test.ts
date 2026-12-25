// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { buildAtlas, type Atlas } from '../../../domain/world/atlas'
import { PERSON, WALK_FRAMES } from '../art/people'
import { NOTHING_COVERED } from '../covered'
import { SHEET_ROW } from '../town/folk'
import { createGlobeEngine, type GlobeEngine, type Place } from './engine'
import { brewWeather, createPlanet, type Planet } from './planet'

const VIEW = { width: 1200, height: 760 }
const BARS = { head: 60, foot: 170 }
const TAG = { width: 130, height: 34 }
const NOON = new Date('2026-06-21T12:00:00Z')
const places: Place[] = worldCatalog.regions.regions.map(region => ({ id: region.id, lat: region.coordinates.lat, lon: region.coordinates.lon, cloth: region.look.accents[0], open: false, settled: null, clearing: 0 }))
const placeOf = (id: string) => places.find(place => place.id === id)!
/** The learner can go to these, and has been to none of them. */
const opened = (...ids: string[]): Place[] => places.map(place => ({ ...place, open: ids.includes(place.id) }))
const settled = (id: string, among = places): Place[] => among.map(place => place.id === id ? { ...place, settled: { level: 1, wall: 'cream', roof: 'red' } as Place['settled'] } : place)

let atlas: Atlas
/** Painting the ground takes a while, and where things are does not depend on it. */
const blank: Planet = { paint() {}, overgrow: () => () => false, overrun: () => () => () => false }
let canvases: ReturnType<typeof recordCanvases>
const running: GlobeEngine[] = []
beforeAll(() => { atlas = buildAtlas(180, 90) })
beforeEach(() => { vi.useFakeTimers(); canvases = recordCanvases() })
afterEach(() => {
  for (const globe of running.splice(0)) globe.dispose()
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals()
})
const pass = (seconds: number) => { vi.advanceTimersByTime(seconds * 1000) }

interface Opening { still?: boolean; known?: Place[]; at?: string; from?: 'orbit' | 'ground'; settle?: boolean; planet?: Planet }

function open({ still = false, known = places, at = 'oaxaca-valley', from = 'orbit', settle = false, planet = blank }: Opening = {}) {
  const canvas = layOut(document.createElement('canvas'), VIEW)
  const events = { over: vi.fn(), pressed: vi.fn() }
  const globe = createGlobeEngine({ canvas, atlas, planet, events, bars: () => BARS })
  running.push(globe)
  const tags = new Map(known.map(({ id }) => [id, layOut(document.createElement('span'), TAG)]))
  globe.setStill(still)
  globe.setClock(NOON)
  globe.setPlaces(known)
  if (known.length > 0) globe.start(placeOf(at), from, settle)
  for (const [id, tag] of tags) globe.pin(id, tag)
  globe.resize()
  globe.setActive(true)
  /** Where a name tag hangs: the middle of its lower edge, in CSS pixels. */
  const tagAt = (id: string) => {
    const [x, y] = [...tags.get(id)!.style.transform.matchAll(/(-?[\d.]+)px/g)].map(([, value]) => Number(value))
    return { x, y }
  }
  const named = () => [...tags].filter(([, tag]) => tag.hasAttribute('data-shown')).map(([id]) => id)
  const touch = (kind: string, x: number, y: number, pointerId = 1) => {
    const event = new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId, clientX: x, clientY: y, pointerType: 'mouse' })
    Object.defineProperty(event, 'timeStamp', { value: performance.now() })
    canvas.dispatchEvent(event)
    return event
  }
  /** Drag from one point to another, a move every frame. */
  const drag = (from: [number, number], to: [number, number], { seconds = 0.2, hold = 0 } = {}) => {
    touch('pointerdown', ...from)
    const moves = Math.max(1, Math.round(seconds * 60))
    for (let move = 1; move <= moves; move += 1) {
      vi.advanceTimersToNextFrame()
      touch('pointermove', from[0] + ((to[0] - from[0]) * move) / moves, from[1] + ((to[1] - from[1]) * move) / moves)
    }
    if (hold > 0) pass(hold)
    touch('pointerup', ...to)
  }
  return { globe, canvas, events, tags, tagAt, named, touch, drag, strokes: (run: () => void) => canvases.during(canvas, run) }
}

describe('flying to a place', () => {
  it('brings it to the middle of the scene', () => {
    const { globe, tagAt, named } = open()
    globe.choose('kyoto-lanes')
    pass(4)
    expect(named()).toContain('kyoto-lanes')
    expect(Math.abs(tagAt('kyoto-lanes').x - VIEW.width / 2)).toBeLessThan(8)
  })

  it.each([
    ['beside a panel', { ...NOTHING_COVERED, right: 480 }, { x: 360, y: null }],
    ['above a tray', { ...NOTHING_COVERED, bottom: 420 }, { x: 600, y: 170 }],
  ])('keeps it in sight %s', (_, covered, middle) => {
    const { globe, tagAt, named } = open()
    globe.choose('kyoto-lanes')
    globe.cover(covered)
    pass(4)
    expect(named()).toContain('kyoto-lanes')
    expect(Math.abs(tagAt('kyoto-lanes').x - middle.x)).toBeLessThan(8)
    // The name hangs a flag's height above the place itself.
    if (middle.y !== null) expect(Math.abs(tagAt('kyoto-lanes').y - middle.y)).toBeLessThan(70)
  })

  it('stays with it when the window changes size', () => {
    const { globe, canvas, tagAt } = open()
    globe.choose('kyoto-lanes')
    pass(4)
    layOut(canvas, { width: 700, height: 700 })
    globe.resize()
    pass(0.1)
    expect(Math.abs(tagAt('kyoto-lanes').x - 350)).toBeLessThan(8)
  })

  it('is where it was left when another page has been in front of it', () => {
    const { globe, canvas, tagAt } = open()
    globe.choose('kyoto-lanes')
    pass(4)
    const left = tagAt('kyoto-lanes')
    globe.setActive(false)
    layOut(canvas, { width: 0, height: 0 })
    globe.resize()
    expect(tagAt('kyoto-lanes')).toEqual(left)
    layOut(canvas, VIEW)
    globe.resize()
    globe.setActive(true)
    pass(0.1)
    expect(Math.abs(tagAt('kyoto-lanes').x - left.x)).toBeLessThan(2)
  })

  it('goes there at once when motion is reduced', () => {
    const { globe, tagAt } = open({ still: true })
    globe.choose('kyoto-lanes')
    pass(0.05)
    expect(Math.abs(tagAt('kyoto-lanes').x - VIEW.width / 2)).toBeLessThan(8)
  })

  it('pulls back up when the learner comes out of a village', () => {
    const { named } = open({ known: settled('kyoto-lanes'), at: 'kyoto-lanes', from: 'ground', settle: true })
    pass(0.1)
    expect(named()).toEqual([])
    pass(4)
    expect(named()).toContain('kyoto-lanes')
  })

  it('glides all the way in while the scene makes room for the plan', () => {
    // Two villages, whose names stay up from any height.
    const { globe, tagAt } = open({ at: 'kyoto-lanes', known: settled('jaipur-bazaar', settled('kyoto-lanes')) })
    const span = () => Math.abs(tagAt('kyoto-lanes').x - tagAt('jaipur-bazaar').x)
    globe.choose('kyoto-lanes')
    pass(5)
    const near = span()
    globe.choose(null)
    pass(5)
    const far = span()
    expect(near).toBeGreaterThan(far * 1.4)
    globe.choose('kyoto-lanes')
    // The row of places narrows as the plan opens beside it.
    globe.resize()
    vi.advanceTimersToNextFrame()
    expect(Math.abs(span() - far)).toBeLessThan(far * 0.1)
    pass(5)
    expect(Math.abs(span() - near)).toBeLessThan(2)
  })

  it('comes up as far as ever when it was sent there from a village', () => {
    const apart = (from: 'orbit' | 'ground') => {
      const { globe, tagAt, named } = open({ at: 'kyoto-lanes', from })
      globe.choose('kyoto-lanes')
      pass(5)
      expect(named()).toEqual(expect.arrayContaining(['kyoto-lanes', 'sichuan-tea-hills']))
      return tagAt('kyoto-lanes').x - tagAt('sichuan-tea-hills').x
    }
    expect(Math.abs(apart('ground') - apart('orbit'))).toBeLessThan(2)
  })

  it('takes the names away while it falls towards a village', () => {
    const { globe, named } = open({ known: settled('oaxaca-valley') })
    pass(1)
    expect(named()).toContain('oaxaca-valley')
    globe.dive('oaxaca-valley')
    pass(2)
    expect(named()).toEqual([])
  })
})

describe('the names on the globe', () => {
  const boxOf = ({ x, y }: { x: number; y: number }) => ({ left: x - TAG.width / 2, right: x + TAG.width / 2, top: y - TAG.height, bottom: y })

  it('never cover each other or run under the menus, wherever it is turned', () => {
    const { globe, named, tagAt } = open({ known: settled('andalusia-coast', settled('provence-village')) })
    globe.lean(1.9)
    let most = 0
    for (let turn = 0; turn < 16; turn += 1) {
      globe.turn(44, turn % 2 ? 24 : -24)
      pass(1.6)
      const boxes = named().map(id => ({ id, ...boxOf(tagAt(id)) }))
      most = Math.max(most, boxes.length)
      for (const [index, a] of boxes.entries()) {
        expect(a.left, a.id).toBeGreaterThanOrEqual(0)
        expect(a.right, a.id).toBeLessThanOrEqual(VIEW.width)
        expect(a.top, a.id).toBeGreaterThanOrEqual(BARS.head)
        expect(a.bottom, a.id).toBeLessThanOrEqual(VIEW.height - BARS.foot)
        for (const b of boxes.slice(index + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.id} over ${b.id}`).toBe(true)
      }
    }
    expect(most).toBeGreaterThan(2)
  })

  it('show only the learner’s own villages until they lean in', () => {
    const { globe, named } = open({ known: settled('andalusia-coast'), at: 'andalusia-coast', settle: true })
    pass(1)
    expect(named()).toEqual(['andalusia-coast'])
    globe.lean(1.8)
    pass(2)
    expect(named().length).toBeGreaterThan(1)
    expect(named()).toContain('andalusia-coast')
  })

  it('show where else the learner can go from any height', () => {
    const { named } = open({ known: opened('oaxaca-valley', 'andalusia-coast'), settle: true })
    pass(1)
    expect(named()).toEqual(['oaxaca-valley'])
  })

  it('always name what is pointed at', () => {
    const { globe, named } = open()
    pass(1)
    expect(named()).toEqual([])
    globe.point('oaxaca-valley')
    expect(named()).toEqual(['oaxaca-valley'])
    globe.point(null)
    expect(named()).toEqual([])
  })
})

describe('the hand on the globe', () => {
  /** The place itself, a little under its flag. */
  const spotOf = ({ tagAt }: ReturnType<typeof open>, id: string): [number, number] => [tagAt(id).x, tagAt(id).y + 30]

  it('presses the place under a tap, and nothing on bare ground', () => {
    const view = open()
    view.globe.choose('kyoto-lanes')
    pass(4)
    const at = spotOf(view, 'kyoto-lanes')
    view.touch('pointerdown', ...at)
    view.touch('pointerup', ...at)
    expect(view.events.pressed).toHaveBeenLastCalledWith('kyoto-lanes')
    view.touch('pointerdown', 40, 400)
    view.touch('pointerup', 40, 400)
    expect(view.events.pressed).toHaveBeenLastCalledWith(null)
  })

  it('does not press what it was dragged from', () => {
    const view = open()
    view.globe.choose('kyoto-lanes')
    pass(4)
    const [x, y] = spotOf(view, 'kyoto-lanes')
    view.drag([x, y], [x + 60, y])
    expect(view.events.pressed).not.toHaveBeenCalled()
  })

  it('says what it rests on, once, and when it leaves', () => {
    const view = open()
    view.globe.choose('kyoto-lanes')
    pass(4)
    const [x, y] = spotOf(view, 'kyoto-lanes')
    view.touch('pointermove', x, y)
    view.touch('pointermove', x + 1, y)
    view.touch('pointerleave', x + 400, y)
    expect(view.events.over.mock.calls).toEqual([['kyoto-lanes'], [null]])
  })

  it('carries the ground along under it', () => {
    const view = open({ settle: true })
    view.globe.point('oaxaca-valley')
    pass(0.1)
    const before = view.tagAt('oaxaca-valley')
    view.drag([600, 330], [680, 330], { hold: 0.3 })
    pass(0.05)
    expect(Math.abs(view.tagAt('oaxaca-valley').x - before.x - 80)).toBeLessThan(14)
  })

  it('throws it, and it slows to a stop', () => {
    const view = open({ settle: true })
    view.globe.point('oaxaca-valley')
    pass(0.1)
    view.drag([600, 330], [660, 330], { seconds: 0.12 })
    const let_go = view.tagAt('oaxaca-valley').x
    pass(0.4)
    const later = view.tagAt('oaxaca-valley').x
    expect(later - let_go).toBeGreaterThan(12)
    pass(3)
    const stopped = view.tagAt('oaxaca-valley').x
    pass(0.5)
    expect(Math.abs(view.tagAt('oaxaca-valley').x - stopped)).toBeLessThan(2)
  })

  it.each([['it is held a moment before letting go', false, 0.3], ['motion is reduced', true, 0]])('leaves it where it was let go when %s', (_, still, hold) => {
    const view = open({ settle: true, still })
    view.globe.point('oaxaca-valley')
    pass(0.1)
    view.drag([600, 330], [660, 330], { seconds: 0.12, hold })
    pass(0.05)
    const there = view.tagAt('oaxaca-valley').x
    pass(1)
    expect(Math.abs(view.tagAt('oaxaca-valley').x - there)).toBeLessThan(2)
  })

  it('leans in with a pinch or the wheel, as far as it goes, without scrolling the page', () => {
    const view = open({ known: settled('andalusia-coast'), at: 'andalusia-coast', settle: true })
    const wheel = new WheelEvent('wheel', { deltaY: -4000, cancelable: true })
    view.canvas.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
    pass(2)
    expect(view.named().length).toBeGreaterThan(1)
    view.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 9000, cancelable: true }))
    pass(2)
    expect(view.named()).toEqual(['andalusia-coast'])
    view.touch('pointerdown', 560, 330, 1)
    view.touch('pointerdown', 640, 330, 2)
    for (let reach = 0; reach < 160; reach += 20) { view.touch('pointermove', 560 - reach, 330, 1); view.touch('pointermove', 640 + reach, 330, 2) }
    view.touch('pointerup', 420, 330, 1)
    view.touch('pointerup', 780, 330, 2)
    pass(1)
    expect(view.named().length).toBeGreaterThan(1)
  })
})

describe('left to itself', () => {
  const drift = (view: ReturnType<typeof open>, seconds: number) => {
    const before = view.tagAt('oaxaca-valley').x
    pass(seconds)
    return Math.abs(view.tagAt('oaxaca-valley').x - before)
  }

  it('starts to turn after a while, and not while a place is chosen', () => {
    const view = open({ known: settled('oaxaca-valley') })
    pass(0.2)
    expect(drift(view, 1.5)).toBeLessThan(1)
    expect(drift(view, 6)).toBeGreaterThan(10)
    view.globe.choose('oaxaca-valley')
    pass(4)
    expect(drift(view, 8)).toBeLessThan(1)
  })

  it('keeps still when motion is reduced, and is only drawn again when something changes', () => {
    const view = open({ known: settled('oaxaca-valley'), still: true })
    pass(0.5)
    expect(drift(view, 12)).toBe(0)
    expect(view.strokes(() => pass(3))).toHaveLength(0)
    expect(view.strokes(() => { view.globe.point('oaxaca-valley'); pass(0.1) }).length).toBeGreaterThan(0)
  })

  it('leaves the brambles everything but the land around the villages, and asks again only when that changes', () => {
    const overgrow = vi.fn(() => () => true)
    const { globe } = open({ planet: { ...blank, overgrow } })
    expect(overgrow).toHaveBeenLastCalledWith([])
    const home = settled('oaxaca-valley').map(place => ({ ...place, clearing: place.settled ? 9 : 0 }))
    globe.setPlaces(home)
    globe.setPlaces([...home])
    expect(overgrow).toHaveBeenCalledTimes(2)
    expect(overgrow).toHaveBeenLastCalledWith([{ lat: placeOf('oaxaca-valley').lat, lon: placeOf('oaxaca-valley').lon, reach: 9 }])
  })

  it('asks for no frames while it is off screen, unfocused or gone', () => {
    const { globe } = open()
    pass(0.5)
    globe.setActive(false)
    expect(vi.getTimerCount()).toBe(0)
    globe.setActive(true)
    expect(vi.getTimerCount()).toBe(1)
    window.dispatchEvent(new Event('blur'))
    expect(vi.getTimerCount()).toBe(0)
    window.dispatchEvent(new Event('focus'))
    expect(vi.getTimerCount()).toBe(1)
    // A press only ever comes to a window in front, also where nobody says that it is there again.
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pointerdown'))
    expect(vi.getTimerCount()).toBe(1)
    globe.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('before there were any brambles', () => {
  const BABEL = { lat: 32.5, lon: 44.4 }
  /** The world as it was, on a planet that writes down how far the brambles are. */
  function before(still = false) {
    const shares: number[] = []
    const view = open({ still, known: [], planet: { ...blank, overrun: () => share => { shares.push(share); return () => share === 1 } } })
    const sheet = document.createElement('canvas')
    sheet.width = PERSON.width * WALK_FRAMES; sheet.height = PERSON.height * 4
    view.globe.remember(BABEL, sheet)
    /** Where somebody stands on it, and which pose of theirs is shown. */
    const wanderer = () => {
      const seen = view.strokes(() => vi.advanceTimersToNextFrame()).filter(stroke => stroke.art === sheet)
      expect(seen).toHaveLength(1)
      return { y: seen[0].y, frame: seen[0].part.x / PERSON.width, heading: seen[0].part.y / PERSON.height }
    }
    return { ...view, shares, wanderer }
  }

  it('shows the edge of the world, with somebody walking along it', () => {
    const { shares, wanderer } = before()
    const frames = new Set<number>()
    for (let turn = 0; turn < 12; turn += 1) { frames.add(wanderer().frame); pass(0.1) }
    expect(frames.size).toBe(WALK_FRAMES)
    expect(wanderer().heading).toBe(SHEET_ROW.right)
    expect(wanderer().y).toBeGreaterThan(VIEW.height * 0.2)
    expect(shares).toEqual([0])
  })

  it('has them stop and look up while the brambles come over it and the view rises', () => {
    const { globe, shares, wanderer } = before()
    pass(1)
    const low = wanderer().y
    const done = vi.fn()
    globe.overrun(3, done)
    pass(1.5)
    expect(wanderer()).toMatchObject({ frame: 0, heading: SHEET_ROW.down })
    expect(done).not.toHaveBeenCalled()
    pass(3)
    expect(done).toHaveBeenCalledOnce()
    expect(shares.at(-1)).toBe(1)
    expect([...shares].sort((a, b) => a - b)).toEqual(shares)
    pass(4)
    expect(wanderer().y).toBeLessThan(low - 40)
    expect(shares.at(-1)).toBe(1)
  })

  it('has them everywhere at once when motion is reduced, with somebody standing there', () => {
    const { globe, shares, wanderer } = before(true)
    expect(wanderer()).toMatchObject({ frame: 0, heading: SHEET_ROW.down })
    const done = vi.fn()
    globe.overrun(3, done)
    pass(0.1)
    expect(done).toHaveBeenCalledOnce()
    expect(shares).toEqual([0, 1])
  })
})

it('draws every pixel of the globe as a whole number of screen pixels', () => {
  const { globe, strokes } = open({ planet: createPlanet(atlas, brewWeather(4, 96, 48)) })
  globe.choose('kyoto-lanes')
  const drawn = strokes(() => pass(0.8))
  expect(drawn.length).toBeGreaterThan(100)
  for (const { kind, part, x, y, width, height } of drawn) {
    expect([x, y].every(Number.isInteger)).toBe(true)
    if (kind === 'image') expect([width % part.width, height % part.height]).toEqual([0, 0])
  }
})
