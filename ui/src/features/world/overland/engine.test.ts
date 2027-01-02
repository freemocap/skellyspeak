// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { kmTo, turned, type At } from '../../../domain/world/land'
import { eyeQuat, rollOfQuat } from '../../../domain/world/quat'
import { drained } from '../../../domain/world/work'
import { FIRST_LAYERS } from '../../../state/world/sky'
import { babelInks } from './babel-inks'
import { baseScale, geoAt, measureViewport, nextZoomStop, projectPoint } from './camera'
import { createOverlandEngine, type OverlandCallbacks, type OverlandEngine, type OverlandWords } from './engine'
import { forgetLand } from './kept-land'
import { joinSight } from './network-join'
import { OverlandWorld, type OverlandPlace, type OverlandSpot } from './state'

// These draw every picture of a long way, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

/** Dry land all over, unless a test floods some of it. */
const globe: Globe = { width: GW, height: GH, ground: new Uint8Array(GW * GH).fill(4), relief: new Uint8Array(GW * GH).fill(60), offshore: new Uint8Array(GW * GH), river: new Uint8Array(GW * GH) }
/** A page of the ground takes a second to paint, so there is only one where somebody comes down to it. */
const pages = vi.hoisted(() => ({ wanted: false, made: new Map<string, unknown>() }))
vi.mock('./page-worker', async () => {
  const { pageAt, paintPage } = await vi.importActual<typeof import('./page')>('./page')
  // One continent around the first two places, with nothing but sea to the south of it.
  const [west, east, south, north] = [-60, 60, -4, 60], land = { kind: 0, lon: Float32Array.from([west, east, east, west]), lat: Float32Array.from([north, north, south, south]), west, east, south, north }
  const request = async (row: number, col: number) => {
    if (!pages.wanted) return null
    const at = pageAt(row, col), page = pages.made.get(at.key) ?? drained(paintPage(at, globe, [land], []))
    pages.made.set(at.key, page)
    return page
  }
  return { createPageClient: () => ({ request, coast: async () => null, leaf: async () => null, dispose() {} }) }
})

const place = (id: string, lat: number, lon: number, more: Partial<OverlandPlace> = {}): OverlandPlace => ({ id, name: id, village: true, lat, lon, icon: null, known: '', who: '', gives: '', landing: false, ...more })
/** Cities that can be seen from space, and a village next to the first of them. */
const PLACES = [place('Here', 0, 0, { city: 1, people: 9000 }), place('East', 0, 40, { city: 2, people: 9000 }), place('South', -38, 0, { city: 3, people: 9000 }), place('Village', 0.4, 1.6, { people: 5 })]
const [WIDE, HIGH] = [360, 300]
/** Twenty pictures a second are enough to see him move, and a whole globe is painted for each. */
const PICTURE_MS = 50

let engine: OverlandEngine, world: OverlandWorld, surface: HTMLElement, tags: HTMLElement
const callbacks = { onSelect: vi.fn(), onEnter: vi.fn(), onZoomChange: vi.fn(), onNews: vi.fn(), onTooltip: vi.fn(), onLinked: vi.fn() } satisfies OverlandCallbacks
const words = { water: 'water', onceMore: 'once more', named: spot => spot.place.name, enter: spot => `Enter ${spot.place.name}`, games: { cafe: 'Café', gym: 'Gym', garden: 'Garden' }, everybody: 'everybody', tongue: (_code: string, own: string) => ({ name: own, own, supported: false }), inTheSky: () => 'a star' } satisfies OverlandWords

/** A canvas that takes whatever is drawn on it. */
function paper(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const given: Record<string, unknown> = { canvas, createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (text: string) => ({ width: text.length * 7 }) }
  return new Proxy(given, { get: (target, name: string) => name in target ? target[name] : () => {}, set: (target, name: string, value) => { target[name] = value; return true } }) as unknown as CanvasRenderingContext2D
}

beforeEach(() => {
  vi.useFakeTimers()
  pages.wanted = false
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} })
  vi.stubGlobal('Path2D', class { rect() {} })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) { return paper(this) as never })
  vi.stubGlobal('requestAnimationFrame', (paint: FrameRequestCallback) => window.setTimeout(() => paint(performance.now()), PICTURE_MS))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
  Object.assign(window, { innerWidth: WIDE, innerHeight: HIGH })
})
afterEach(() => { engine.dispose(); forgetLand(); globe.ground.fill(4); document.body.replaceChildren(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

const seconds = (long: number) => vi.advanceTimersByTimeAsync(long * 1000)
/** Opens the map with him in the city called Here, as close as `scale` says or with the whole globe in sight. */
async function open(scale = measureViewport(WIDE, HIGH).fit, still = false, places = PLACES): Promise<void> {
  world = new OverlandWorld(places)
  surface = document.createElement('div')
  surface.setPointerCapture = () => {}
  const canvas = document.createElement('canvas')
  tags = document.createElement('div')
  surface.append(canvas, tags)
  document.body.append(surface)
  engine = createOverlandEngine({ surface, canvas, tagsHost: tags, globe, outlines: new Uint8Array(), world, callbacks, words: () => words, coveredRects: () => [], initialHero: { lat: 0, lon: 0 }, initialEye: { lat: 0, lon: 0, s: scale }, whole: true })
  engine.setStill(still)
  engine.view({ layers: { ...FIRST_LAYERS, names: true }, moment: null, clouds: null, lightning: [] })
  await seconds(1)
}

const spot = (name: string): OverlandSpot => world.get(name)!
const names = () => [...tags.querySelectorAll<HTMLButtonElement>('button.place-name')].filter(name => !name.hidden)
const nameOf = (text: string) => { const name = names().find(name => name.textContent === text); if (!name) throw new Error(`Nothing is called ${text}, only ${names().map(name => name.textContent).join(', ')}`); return name }
/** Where the name of a place is written: the middle of its upper edge. */
const whereIs = (text: string) => { const [, sign, x, y] = /^calc\(-50% ([+-]) (\d+)px\) (-?\d+)px$/.exec(nameOf(text).style.translate)!; return { x: Number(`${sign}${x}`), y: Number(y) } }
const point = (type: string, at: { x: number; y: number }, target: Element, pointerType: string) => target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }), { pointerId: 1, pointerType }))
/** Presses the map somewhere, as a mouse or a finger does. */
function press(at: { x: number; y: number }, pointerType = 'mouse', target: Element = surface.firstElementChild!): void {
  point('pointerdown', at, target, pointerType)
  point('pointerup', at, target, pointerType)
}
/** The light of a place is right above its name. */
const lightOf = (text: string) => { const { x, y } = whereIs(text); return { x, y: y - 6 } }
/** The browser says that the mouse has pressed a name once it is let go of there. */
function pressName(text: string, detail = 1): void {
  const name = nameOf(text), at = whereIs(text)
  press({ x: at.x, y: at.y + 6 }, 'mouse', name)
  name.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
}
const tilesFrom = (at: At, name: string) => kmTo(at, spot(name).place) / 15
/** An ocean between two meridians. It has to be there before the globe is. */
const flood = (west: number, east: number) => { for (let n = 0; n < GW * GH; n += 1) { const lon = (n % GW + 0.5) / GW * 360 - 180; if (lon > west && lon < east) globe.ground[n] = 0 } }
/** Where on the screen a spot of the globe is, and what is at a spot of the screen. */
const view = () => measureViewport(WIDE, HIGH)
const onScreen = (at: At) => projectPoint(view(), engine.eye, null, at)
const under = ({ x, y }: { x: number; y: number }) => geoAt(view(), engine.eye, null, x, y)!
/** Looks at him in every picture until he has come to rest, for so many seconds at most. */
async function watch<X>(long: number, look: () => X): Promise<X[]> {
  const list: X[] = []
  for (let nth = 0; nth < long / (PICTURE_MS / 1000); nth += 1) { await seconds(PICTURE_MS / 1000); list.push(look()) }
  return list
}

describe('a press on a place', () => {
  it('sends Skelly there at once and says what there is to know, but does not go in', async () => {
    await open()
    expect(nameOf('Enter Here')).toHaveClass('is-here')
    press(lightOf('East'))
    expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('East'))
    await seconds(0.7)
    // He is on his way, and the camera has stayed where it was.
    expect(engine.hero.lon).toBeGreaterThan(5)
    expect(engine.hero.lon).toBeLessThan(39)
    expect(engine.eye.lon).toBeCloseTo(0, 5)
    expect(names().some(name => name.classList.contains('is-here'))).toBe(false)
    await seconds(2.5)
    expect(tilesFrom(engine.hero, 'East')).toBeLessThan(3)
    expect(nameOf('Enter East')).toHaveClass('is-here')
    // The card is not opened anew once he is there: somebody may have closed it.
    expect(callbacks.onSelect).toHaveBeenCalledOnce()
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('changes his course while he is on the way', async () => {
    await open()
    press(lightOf('East'))
    await seconds(0.6)
    press(lightOf('South'))
    const turned = { ...engine.hero }
    await seconds(0.1)
    // He goes on from where he is.
    expect(kmTo(turned, engine.hero)).toBeLessThan(1500)
    await seconds(3)
    expect(tilesFrom(engine.hero, 'South')).toBeLessThan(3)
    expect(callbacks.onSelect.mock.calls.map(([to]) => to.place.name)).toEqual(['East', 'South'])
  })

  it('puts him there without any motion for whoever wants none', async () => {
    await open(undefined, true)
    press(lightOf('East'))
    expect(tilesFrom(engine.hero, 'East')).toBeLessThan(3)
  })
})

describe('the light of a place', () => {
  /** Two cities as far from each other as can be, with nothing in between. */
  const pair = [place('Here', 0, 0, { city: 1, people: 9000 }), place('Tokyo', 0, 40, { city: 0, people: 37_000 }), place('Bremen', 0, -40, { city: 90, people: 5100 })]
  /** Which of them somebody means who presses so many pixels above the middle of one. */
  const above = async (name: string, by: number) => {
    callbacks.onSelect.mockClear()
    const { x, y } = onScreen(spot(name).place)
    press({ x, y: y - by })
    await seconds(0.1)
    return callbacks.onSelect.mock.calls.flatMap(([found]) => (found as OverlandSpot | null)?.place.name ?? [])
  }

  it('can be pressed as far as it goes, which is farther the more people live there', async () => {
    await open(undefined, true, pair)
    expect([await above('Tokyo', 0), await above('Bremen', 0)]).toEqual([['Tokyo'], ['Bremen']])
    expect([await above('Tokyo', 16), await above('Bremen', 16)]).toEqual([['Tokyo'], []])
  })

  it('stays with its name under the colors of the languages, and a map of them has their names as well', async () => {
    await open()
    const layers = { ...FIRST_LAYERS, names: true }, written = () => [names().some(name => name.textContent === 'East'), [...tags.querySelectorAll<HTMLElement>('.tongue-name')].some(name => !name.hidden)]
    const show = async (languages: boolean, chart?: { inks: readonly number[]; among: ReadonlySet<string> | null }) => {
      engine.view({ layers: { ...layers, languages }, moment: null, clouds: null, lightning: [], chart })
      await seconds(0.3)
      return written()
    }
    const all = { inks: babelInks([]), among: null }
    expect([await show(false), await show(true), await show(true, all), await show(false, all)]).toEqual([[true, false], [true, false], [true, true], [true, false]])
    // Only those that somebody has asked for.
    await show(true, { ...all, among: new Set(['is']) })
    expect([...tags.querySelectorAll<HTMLElement>('.tongue-name')].filter(name => !name.hidden).length).toBeLessThan(2)
  })
})

describe('signs for what there is to play', () => {
  /** The map with a café and a gym in the city that he is not in. */
  const begin = async () => { await open(); spot('East').games = ['cafe', 'gym'] }
  const look = async (layers: Partial<typeof FIRST_LAYERS>) => { engine.view({ layers: { ...FIRST_LAYERS, ...layers }, moment: null, clouds: null, lightning: [] }); await seconds(0.3); return names().map(name => name.getAttribute('aria-label') ?? name.textContent).sort() }

  it('stand under a town with the names of cities off, and only as long as their switch is on', async () => {
    await begin()
    expect(await look({ names: false })).toEqual(['East, Café, Gym', 'Enter Here'])
    expect(names().find(name => name.classList.contains('is-bare'))!.querySelectorAll('canvas')).toHaveLength(2)
    expect(await look({ names: false, games: false })).toEqual(['Enter Here'])
    expect(await look({ names: true, games: false })).toEqual(['East', 'Enter Here', 'South'])
    // Where he stands is always written, and so are the signs of that place.
    Object.assign(spot('East'), { games: [] })
    Object.assign(spot('Here'), { games: ['garden'] })
    expect(await look({ names: true })).toEqual(['East', 'Enter Here, Garden', 'South'])
  })

  it('say what they are to whoever points at the town, and are pressed like a name', async () => {
    await begin()
    await look({ names: false })
    const signs = names().find(name => name.classList.contains('is-bare'))!, box = onScreen(spot('East').place)
    point('pointermove', { x: box.x, y: box.y }, surface.firstElementChild!, 'mouse')
    await seconds(0.2)
    expect(signs).toHaveClass('world-button')
    expect(signs.firstChild).toHaveTextContent('East')
    signs.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    expect(callbacks.onSelect).toHaveBeenLastCalledWith(spot('East'))
  })
})

describe('a press anywhere else', () => {
  /** Two spots of the globe where there is no place: one on land, and one in an ocean. */
  const [LAND, SEA] = [{ lat: 9, lon: -20 }, { lat: 8, lon: 22 }]

  it.each([['the whole globe', 1], ['a marble', 0.3], ['closer by', 2.4]])('sends him to exactly that spot and does not move the camera, seen as %s', async (_, close) => {
    flood(12, 34)
    await open(measureViewport(WIDE, HIGH).fit * close)
    for (const goal of [LAND, SEA]) {
      const before = { ...engine.eye }, at = onScreen(goal), wanted = under({ x: Math.round(at.x), y: Math.round(at.y) })
      press({ x: Math.round(at.x), y: Math.round(at.y) })
      await seconds(6)
      expect(kmTo(engine.hero, wanted)).toBeLessThan(0.01)
      expect(engine.eye).toEqual(before)
      expect(engine.hero.afloat).toBe(goal === SEA)
    }
    expect(callbacks.onNews).not.toHaveBeenCalled()
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('closes the card that is open, and sends him as well', async () => {
    await open()
    press(lightOf('East'))
    await seconds(0.3)
    const { x, y } = onScreen(LAND)
    press({ x, y })
    expect(callbacks.onSelect).toHaveBeenLastCalledWith(null)
    await seconds(4)
    expect(kmTo(engine.hero, LAND)).toBeLessThan(1)
  })

  it('has him walk on land and row on the water, with one change at each coast', async () => {
    flood(16, 44)
    await open()
    const { x, y } = onScreen({ lat: 20, lon: 68 })
    press({ x, y })
    const seen = await watch(5, () => ({ lon: engine.hero.lon, afloat: engine.hero.afloat, face: engine.hero.face }))
    const changes = seen.filter(({ afloat }, nth) => nth > 0 && afloat !== seen[nth - 1].afloat)
    expect(changes.map(({ afloat }) => afloat)).toEqual([true, false])
    expect(Math.abs(changes[0].lon - 16)).toBeLessThan(5)
    expect(Math.abs(changes[1].lon - 44)).toBeLessThan(5)
    // He looks where he goes.
    expect(seen[10].face).toBe('side')
    expect(engine.hero.left).toBe(false)
  })

  it('leaves his boat as it lies, and turns him to whoever looks on when he is on land', async () => {
    flood(12, 34)
    await open()
    press(onScreen(SEA))
    await seconds(4)
    expect(engine.hero).toMatchObject({ face: 'side', left: false, afloat: true })
    press(onScreen(LAND))
    await seconds(4)
    expect(engine.hero).toMatchObject({ face: 'down', afloat: false })
  })

  it('leaves the camera to whoever pulls the globe along, and he goes on', async () => {
    await open()
    const { x, y } = onScreen({ lat: 10, lon: 55 }), canvas = surface.firstElementChild!
    press({ x, y })
    await seconds(0.4)
    point('pointerdown', { x: 200, y: 150 }, canvas, 'mouse')
    point('pointermove', { x: 120, y: 150 }, canvas, 'mouse')
    point('pointerup', { x: 120, y: 150 }, canvas, 'mouse')
    const pulled = { ...engine.eye }
    expect(pulled.lon).toBeGreaterThan(20)
    await seconds(4)
    expect(engine.eye).toEqual(pulled)
    expect(kmTo(engine.hero, { lat: 10, lon: 55 })).toBeLessThan(150)
  })

  it('turns the globe along where he would leave the picture, and no further than that', async () => {
    await open()
    const goal = { lat: 5, lon: 60 }
    press(onScreen(goal))
    await seconds(0.1)
    // Somebody comes closer with the button while he runs, until the spot is out of the picture.
    engine.zoomStep(1)
    engine.zoomStep(1)
    const seen = await watch(5, () => ({ x: onScreen(engine.hero).x, lon: engine.eye.lon }))
    expect(kmTo(engine.hero, goal)).toBeLessThan(1)
    for (const { x } of seen) expect(x).toBeLessThan(WIDE)
    // It has stood still at first, and he is all in the picture at the end, but not in the middle of it.
    expect(seen[4].lon).toBe(0)
    expect(engine.eye.lon).toBeGreaterThan(10)
    expect(seen[seen.length - 1].x).toBeGreaterThan(WIDE - 60)
    expect(seen[seen.length - 1].x).toBeLessThan(WIDE - 30)
  })
})

describe('two presses, one after the other', () => {
  it.each([['mouse', 1], ['mouse', 2.4], ['touch', 1]])('bring that spot one step closer, with a %s, and he is on his way there', async (pointerType, close) => {
    const from = measureViewport(WIDE, HIGH).fit * close
    await open(from)
    const { x, y } = onScreen({ lat: 25, lon: -20 }), wanted = under({ x, y })
    press({ x, y }, pointerType)
    await seconds(0.15)
    expect(engine.eye.s).toBe(from)
    press({ x: x + 2, y }, pointerType)
    await seconds(3)
    expect(engine.eye.s).toBeCloseTo(nextZoomStop(view(), from, 1), 6)
    // The spot has stayed where it was, and he stands on it.
    expect(Math.hypot(onScreen(wanted).x - x, onScreen(wanted).y - y)).toBeLessThan(3)
    expect(kmTo(engine.hero, wanted)).toBeLessThan(1)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('do the same on a place, and do not go in', async () => {
    await open()
    const from = engine.eye.s, at = lightOf('East')
    press(at)
    await seconds(0.1)
    press(at)
    await seconds(3)
    expect(engine.eye.s).toBeCloseTo(nextZoomStop(view(), from, 1), 6)
    expect(tilesFrom(engine.hero, 'East')).toBeLessThan(3)
    expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('East'))
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('mean the map also where a name has come to lie under the second one', async () => {
    await open()
    const from = engine.eye.s, at = lightOf('East')
    press(at, 'touch')
    await seconds(0.1)
    press({ x: at.x, y: at.y + 12 }, 'touch', nameOf('East'))
    await seconds(4)
    expect(engine.eye.s).toBeCloseTo(nextZoomStop(view(), from, 1), 6)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('are two single ones if there is some time between them', async () => {
    await open()
    const from = engine.eye.s, { x, y } = onScreen({ lat: 25, lon: -20 })
    press({ x, y })
    await seconds(0.5)
    press({ x, y })
    await seconds(3)
    expect(engine.eye.s).toBe(from)
  })
})

describe('the name of a place', () => {
  it('goes in at once where he is, without a card', async () => {
    await open()
    pressName('Enter Here')
    await seconds(0.6)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
    expect(callbacks.onSelect).not.toHaveBeenCalled()
  })

  it('sends him there from far away, and he goes in when he arrives', async () => {
    await open()
    pressName('East')
    expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('East'))
    await seconds(1)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
    await seconds(2.5)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('East').place, spot('East'))
  })

  it.each([
    ['a press on another place', () => press(lightOf('South'))],
    ['a press on open land', () => press({ x: 60, y: HIGH / 2 })],
    ['closing the card', () => engine.select(null)],
    ['Escape', () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    ['a press on anything beside the map', () => { const button = document.createElement('button'); document.body.append(button); point('pointerdown', { x: 0, y: 0 }, button, 'mouse') }],
  ])('does not go in after %s', async (_, instead) => {
    await open()
    pressName('East')
    await seconds(0.4)
    instead()
    await seconds(5)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })

  it('goes in right away when somebody cannot wait and presses it again', async () => {
    await open()
    pressName('East')
    await seconds(0.2)
    pressName('East')
    await seconds(0.7)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('East').place, spot('East'))
  })

  it('is pressed by a mouse that came down on it, even if the globe has moved the name away since', async () => {
    await open()
    const name = nameOf('Enter Here'), { x, y } = whereIs('Enter Here'), at = { x, y: y + 6 }
    point('pointerdown', at, name, 'mouse')
    // What is under the mouse by now is the map, so the browser does not call it a click on the name.
    point('pointerup', at, surface.firstElementChild!, 'mouse')
    await seconds(0.6)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
  })

  it('can be pressed with the keys, and pulls the map along without being pressed', async () => {
    await open()
    expect(nameOf('Enter Here').tabIndex).toBe(0)
    expect(nameOf('East').tabIndex).toBe(-1)
    const name = nameOf('East'), { x, y } = whereIs('East')
    point('pointerdown', { x, y: y + 5 }, name, 'mouse')
    point('pointermove', { x: x - 60, y: y + 5 }, name, 'mouse')
    point('pointerup', { x: x - 60, y: y + 5 }, name, 'mouse')
    name.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await seconds(0.5)
    expect(engine.eye.lon).toBeGreaterThan(5)
    expect(callbacks.onSelect).not.toHaveBeenCalled()
    // A press with the keys comes without a pointer.
    nameOf('Enter Here').click()
    await seconds(1)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
  })
})

describe('a finger', () => {
  it('means the place above its name, and the name only where the name is', async () => {
    await open()
    // Browsers say that the finger has come down on the button that is next to it.
    press(lightOf('East'), 'touch', nameOf('East'))
    nameOf('East').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await seconds(4)
    expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('East'))
    expect(callbacks.onEnter).not.toHaveBeenCalled()
    const { x, y } = whereIs('Enter East')
    press({ x, y: y + 8 }, 'touch', nameOf('Enter East'))
    await seconds(1)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('East').place, spot('East'))
  })
})

describe('the keys', () => {
  it('turn the globe until a place is in the middle, send him there, and go in', async () => {
    await open()
    const key = (type: string, name: string) => document.body.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true }))
    key('keydown', 'ArrowRight')
    for (let n = 0; n < 60 && !names().some(name => name.textContent === 'East' && name.classList.contains('world-button')); n += 1) await seconds(0.05)
    key('keyup', 'ArrowRight')
    key('keydown', 'Enter')
    expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('East'))
    await seconds(4)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
    key('keydown', 'Enter')
    await seconds(1)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('East').place, spot('East'))
  })
})

describe('on the ground', () => {
  const comeDown = () => { pages.wanted = true; return open(baseScale(measureViewport(WIDE, HIGH))) }

  it('walks to a place that can be seen, and turns to whoever looks on', async () => {
    await comeDown()
    const start = { ...engine.hero }
    press(lightOf('Village'))
    await seconds(0.4)
    // On foot he has got a few steps far.
    expect(kmTo(start, engine.hero)).toBeGreaterThan(5)
    expect(kmTo(start, engine.hero)).toBeLessThan(150)
    await seconds(4)
    expect(tilesFrom(engine.hero, 'Village')).toBeLessThan(3)
    expect(engine.hero.face).toBe('down')
    expect(nameOf('Enter Village')).toHaveClass('is-here')
  }, 20_000)

  it('goes to any spot that is pressed, and takes the map along', async () => {
    await comeDown()
    press({ x: 300, y: 60 })
    await seconds(0.3)
    // The map comes along little by little.
    expect(engine.hero.lon).toBeGreaterThan(engine.eye.lon)
    expect(engine.eye.lon).toBeGreaterThan(0)
    await seconds(4)
    // As many tiles as there are pixels to them.
    const tile = baseScale(view())
    expect(kmTo(engine.hero, { lat: 0, lon: engine.hero.lon }) / 15).toBeCloseTo((HIGH / 2 - 60) / tile, 0)
    expect(Math.abs(turned(engine.eye.lon - engine.hero.lon))).toBeLessThan(0.05)
    expect(engine.eye.s).toBe(tile)
  }, 20_000)

  it('has him hop into his boat right at the coast that is drawn there', async () => {
    await comeDown()
    // The coast lies between him and the spot that is pressed, at 4 degrees south.
    engine.hero.lat = -3.2
    engine.eye.lat = -3.4
    engine.wake()
    await seconds(1.2)
    expect(engine.hero.afloat).toBe(false)
    press({ x: WIDE / 2, y: 250 })
    const seen = await watch(3, () => ({ lat: engine.hero.lat, afloat: engine.hero.afloat }))
    const first = seen.find(({ afloat }) => afloat)!
    expect(first.lat).toBeLessThan(-3.7)
    expect(first.lat).toBeGreaterThan(-4.1)
    expect(engine.hero.lat).toBeLessThan(-4.2)
    expect(engine.hero.afloat).toBe(true)
  }, 20_000)

  it('stays where it is while he comes from far away', async () => {
    await comeDown()
    engine.hero.lon = -70
    const before = { ...engine.eye }
    press({ x: 300, y: 60 })
    const seen = await watch(5, () => ({ lon: engine.hero.lon, eye: engine.eye.lon }))
    const there = seen.findIndex(({ lon }) => lon === seen[seen.length - 1].lon)
    expect(there * PICTURE_MS / 1000).toBeLessThan(4)
    for (const { eye } of seen.slice(0, there)) expect(eye).toBe(before.lon)
    // One sees him run up, and not only stand there all of a sudden.
    expect(seen.filter(({ lon }) => Math.abs(lon) < 1.4).length).toBeGreaterThan(8)
  }, 20_000)

  it('goes in at the end of the walk when the name was pressed', async () => {
    await comeDown()
    pressName('Village')
    await seconds(0.3)
    expect(callbacks.onEnter).not.toHaveBeenCalled()
    await seconds(4)
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Village').place, spot('Village'))
  }, 20_000)
})

describe('a world that changes while somebody looks at it', () => {
  /** The same places, one of them with so many tiles of free land around it. */
  const freed = (name: string, goal: number, more: Partial<OverlandPlace> = {}): OverlandWorld => {
    const next = new OverlandWorld(PLACES.map(one => one.name === name ? { ...one, ...more } : one)), one = next.get(name)!
    Object.assign(one, { free: true, goal, r: goal })
    next.settle()
    return next
  }

  it('changes on the map that is there, and he goes on to where he was sent', async () => {
    await open()
    const [here, east] = [nameOf('Enter Here'), nameOf('East')]
    press(lightOf('East'))
    await seconds(0.5)
    const [was, eye] = [{ ...engine.hero }, { ...engine.eye }]
    world = freed('Here', 9)
    expect(engine.renew(world)).toBe(true)
    // Nobody and nothing has moved, and what is written is still the same.
    expect(engine.hero).toMatchObject({ lat: was.lat, lon: was.lon, to: spot('East') })
    expect(engine.eye).toEqual(eye)
    expect(callbacks.onSelect).toHaveBeenCalledOnce()
    // The land around it was not free yet, so one sees that happen.
    expect(spot('Here')).toMatchObject({ goal: 9, r: 0 })
    await seconds(1)
    expect(spot('Here').r).toBeGreaterThan(2)
    expect(spot('Here').r).toBeLessThan(9)
    await seconds(3)
    expect(spot('Here').r).toBe(9)
    expect(tilesFrom(engine.hero, 'East')).toBeLessThan(3)
    expect([nameOf('Here'), nameOf('Enter East')]).toEqual([here, east])
    // Whatever is pressed from now on is a place of the new world.
    press(lightOf('Here'))
    expect(callbacks.onSelect).toHaveBeenLastCalledWith(spot('Here'))
  })

  it('goes on growing from where it is when it changes once more, and shines for as long', async () => {
    await open()
    world = freed('Here', 9)
    world.rings[0].flare = 1
    engine.renew(world)
    await seconds(0.8)
    const { r, ring } = spot('Here'), { flare } = ring!
    expect(r).toBeGreaterThan(1)
    expect(flare).toBeGreaterThan(0.3)
    world = freed('Here', 14)
    engine.renew(world)
    expect(spot('Here').r).toBeCloseTo(r, 5)
    expect(spot('Here').ring!.flare).toBeCloseTo(flare, 5)
    // It is no news a second time, and nothing begins anew.
    await seconds(0.5)
    const later = spot('Here').r
    expect(engine.renew(world)).toBe(false)
    expect(spot('Here').r).toBe(later)
  })

  it('is there at once for whoever wants no motion', async () => {
    await open(undefined, true)
    world = freed('Here', 9)
    engine.renew(world)
    expect(spot('Here').r).toBe(9)
  })

  it('still knows where somebody wants to go in as soon as he is there', async () => {
    await open()
    pressName('East')
    await seconds(0.4)
    world = freed('Here', 9)
    engine.renew(world)
    await seconds(4)
    expect(callbacks.onEnter).toHaveBeenCalledOnce()
    expect(callbacks.onEnter.mock.calls[0][1]).toBe(spot('East'))
  })
})

it('finds him wherever he has gone meanwhile, with the button that leads back to him', async () => {
  pages.wanted = true
  await open()
  press(onScreen({ lat: 5, lon: 62 }))
  await seconds(0.3)
  engine.flyHome()
  await seconds(9)
  expect(kmTo(engine.hero, { lat: 5, lon: 62 })).toBeLessThan(1)
  expect(kmTo(engine.eye, engine.hero)).toBeLessThan(1)
  expect(engine.eye.s).toBe(baseScale(view()) * 2)
}, 30_000)

it('sends him to a place from a list, and turns the globe to it', async () => {
  await open()
  engine.visit(spot('South'))
  expect(callbacks.onSelect).toHaveBeenCalledExactlyOnceWith(spot('South'))
  await seconds(5)
  expect(engine.eye.lat).toBeCloseTo(-38, 0)
  expect(tilesFrom(engine.hero, 'South')).toBeLessThan(3)
})

describe('a town that joins SkellyNet', () => {
  /** The city that he is in has just been linked to the village beside it. */
  const net = netOf([hubAt('here', 0, { placeId: 'Here' }), hubAt('village', 1.6, { lat: 0.4, placeId: 'Village' })], [linkOf('here', 'village', 183)])
  const says = (text: string) => names().some(name => name.textContent === text && name.classList.contains('world-button'))

  it('is seen from where the ends of its lines are, and the other town says its name when the line is there', async () => {
    await open()
    engine.network(net)
    engine.join('here')
    const named = await watch(8, () => says('Village')), first = named.indexOf(true) * PICTURE_MS / 1000, last = named.lastIndexOf(true) * PICTURE_MS / 1000
    expect(kmTo(engine.eye, spot('Here').place)).toBeLessThan(1)
    expect(engine.eye.s).toBeCloseTo(Math.min(baseScale(view()) * 0.6, joinSight(net, 'here', view())!.s), 3)
    // First the camera, then the wave, then the line. After about three seconds all of it is over.
    expect(first).toBeGreaterThan(1.2)
    expect(last - first).toBeGreaterThan(1)
    expect(last - first).toBeLessThan(2.5)
    // The wave is heard once, and each line as it arrives.
    expect(callbacks.onLinked.mock.calls).toEqual([[0], [1]])
    // Nobody draws anything any more once there is nothing to see.
    await seconds(8)
    expect(engine.isSleeping()).toBe(true)
  })

  it('is in sight at once for whoever wants no motion, and a town that is not there moves nobody', async () => {
    await open(undefined, true)
    engine.network(net)
    engine.join('here')
    const there = { ...engine.eye }
    expect(there.s).toBeCloseTo(Math.min(baseScale(view()) * 0.6, joinSight(net, 'here', view())!.s), 3)
    const named = await watch(3, () => says('Village'))
    expect([engine.eye, named.includes(true)]).toEqual([there, false])
    engine.setStill(false)
    engine.join('nowhere')
    await seconds(2)
    expect(engine.eye).toEqual(there)
  })
})

describe('globe spinning and whole-globe title stability', () => {
  it('never freezes when dragged out into space, stays north-up, and never sticks at the poles', async () => {
    await open()
    const canvas = surface.firstElementChild!
    // Grab near the center of the globe and drag straight out past the right edge into space.
    point('pointerdown', { x: WIDE / 2, y: HIGH / 2 }, canvas, 'mouse')
    point('pointermove', { x: WIDE + 40, y: HIGH / 2 }, canvas, 'mouse')
    const afterEdge = engine.eye.lon
    expect(Math.abs(afterEdge)).toBeGreaterThan(20)
    // Continuing to drag in space keeps rotating rather than freezing.
    point('pointermove', { x: WIDE + 90, y: HIGH / 2 }, canvas, 'mouse')
    expect(engine.eye.lon).not.toBeCloseTo(afterEdge, 1)
    expect(rollOfQuat(eyeQuat(engine.eye))).toBeCloseTo(0, 6)
    point('pointerup', { x: WIDE + 90, y: HIGH / 2 }, canvas, 'mouse')

    // Drag up to the North Pole cap, push past it, then immediately reverse upward in the same drag without sticking or flipping 180°.
    engine.eye.lat = 80
    engine.eye.lon = 0
    point('pointerdown', { x: WIDE / 2, y: HIGH / 2 - 30 }, canvas, 'mouse')
    point('pointermove', { x: WIDE / 2, y: HIGH / 2 + 40 }, canvas, 'mouse')
    expect(engine.eye.lat).toBeCloseTo(85, 5)
    expect(Math.abs(engine.eye.lon)).toBeLessThan(1)
    point('pointermove', { x: WIDE / 2, y: HIGH / 2 + 20 }, canvas, 'mouse')
    expect(engine.eye.lat).toBeLessThan(83)
    expect(Math.abs(engine.eye.lon)).toBeLessThan(1)
    expect(rollOfQuat(eyeQuat(engine.eye))).toBeCloseTo(0, 6)
    point('pointerup', { x: WIDE / 2, y: HIGH / 2 + 20 }, canvas, 'mouse')
  })

  it('never oscillates whole-globe mode when keepClear shrinks the viewport for the title overlay', async () => {
    const fullFit = measureViewport(WIDE, HIGH).fit
    // Start zoomed slightly closer than whole-globe, then zoom smoothly into the old [1.12, 1.246] oscillation zone.
    await open(fullFit * 1.6)
    const transitions: boolean[] = []
    let lastWhole: boolean | null = null
    callbacks.onZoomChange.mockImplementation(({ whole }) => {
      if (whole !== lastWhole) {
        transitions.push(whole)
        lastWhole = whole
        // Simulate OverlandScene mounting/unmounting the title + footer panels whenever whole flips.
        engine.keepClear(whole ? { left: 0, right: 0, top: 65, bottom: 45 } : { left: 0, right: 0, top: 0, bottom: 0 })
      }
    })
    engine.zoomTo(fullFit * 1.18)
    await seconds(2)
    // Must flip from false -> true once and stay true without popping back and forth.
    expect(transitions).toEqual([false, true])
  })
})
