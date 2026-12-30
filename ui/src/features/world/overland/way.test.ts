// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { kmTo } from '../../../domain/world/land'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { drained } from '../../../domain/world/work'
import { FIRST_LAYERS } from '../../../state/world/sky'
import { firstSight } from '../town/camera'
import type { Portrait } from '../town/portrait'
import { baseScale, closest, landingScale, measureViewport } from './camera'
import { PER_TILE } from './dive'
import { createOverlandEngine, type OverlandEngine, type OverlandWords, type Rise } from './engine'
import { forgetLand } from './kept-land'
import { pageNear } from './page'
import { inVillage } from './portraits'
import { OverlandWorld, type OverlandPlace } from './state'

// These draw every picture of a long way, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

/** The way from the map down into a village, and back up. Dry land all over, and one page of it for all of these. */
const globe: Globe = { width: GW, height: GH, ground: new Uint8Array(GW * GH).fill(4), relief: new Uint8Array(GW * GH).fill(60), offshore: new Uint8Array(GW * GH), river: new Uint8Array(GW * GH) }
const pages = vi.hoisted(() => ({ asked: 0, late: false, made: new Map<string, unknown>() }))
vi.mock('./page-worker', async () => {
  const { pageAt, paintPage } = await vi.importActual<typeof import('./page')>('./page')
  const [west, east, south, north] = [-60, 60, -60, 60], land = { kind: 0, lon: Float32Array.from([west, east, east, west]), lat: Float32Array.from([north, north, south, south]), west, east, south, north }
  const request = async (row: number, col: number) => {
    pages.asked += 1
    if (pages.late) return null
    const at = pageAt(row, col), page = pages.made.get(at.key) ?? drained(paintPage(at, globe, [land], []))
    pages.made.set(at.key, page)
    return page
  }
  return { createPageClient: () => ({ request, coast: async () => null, leaf: async () => null, dispose() {} }) }
})

const place = (id: string, lat: number, lon: number): OverlandPlace => ({ id, name: id, village: true, lat, lon, icon: null, known: '', who: '', gives: '', landing: false, people: 5 })
const PLACES = [place('Here', 0, 0), place('Beside', 0.4, 1.6)]
const [WIDE, HIGH] = [360, 300]
const PICTURE_MS = 50
const vp = measureViewport(WIDE, HIGH)

let engine: OverlandEngine, world: OverlandWorld, surface: HTMLElement
const callbacks = { onSelect: vi.fn(), onEnter: vi.fn(), onNear: vi.fn(), onDive: vi.fn(), onZoomChange: vi.fn(), onNews: vi.fn(), onTooltip: vi.fn() }
const words = { water: 'water', onceMore: 'once more', named: spot => spot.place.name, enter: spot => `Enter ${spot.place.name}`, games: { cafe: 'Café', gym: 'Gym', garden: 'Garden' }, everybody: 'everybody', tongue: (_code: string, own: string) => ({ name: own, own, supported: false }), inTheSky: () => 'a star' } satisfies OverlandWords

const VILLAGE = { width: 40 * TILE, height: 30 * TILE }
const portraitOf = (id: string): Portrait => {
  const [width, height] = [COUNTRY.width * TILE, COUNTRY.height * TILE], { lat, lon } = PLACES.find(one => one.id === id)!
  return { place: id, at: { lat, lon }, art: Object.assign(document.createElement('canvas'), { width, height }), rim: [], whole: { left: (VILLAGE.width - width) / 2, top: (VILLAGE.height - height) / 2, width, height }, village: VILLAGE, start: { x: 320, y: 470 }, look: { x: 320, y: 458 }, high: null, tint: [255, 255, 255] }
}
/** What somebody sees first who has come in, and where that is on the globe. */
const sight = (portrait: Portrait) => firstSight({ width: WIDE, height: HIGH }, 1, portrait.village, portrait.whole, portrait.look)
const onGlobe = ({ at, village }: Portrait, point: { x: number; y: number }) => inVillage(pageNear(at.lat, at.lon), at, point, village)

function paper(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const given: Record<string, unknown> = { canvas, createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (text: string) => ({ width: text.length * 7 }) }
  return new Proxy(given, { get: (target, name: string) => name in target ? target[name] : () => {}, set: (target, name: string, value) => { target[name] = value; return true } }) as unknown as CanvasRenderingContext2D
}
beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(pages, { asked: 0, late: false })
  callbacks.onEnter.mockReset()
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} })
  vi.stubGlobal('Path2D', class { rect() {} })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) { return paper(this) as never })
  vi.stubGlobal('requestAnimationFrame', (paint: FrameRequestCallback) => window.setTimeout(() => paint(performance.now()), PICTURE_MS))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
  Object.assign(window, { innerWidth: WIDE, innerHeight: HIGH })
})
afterEach(() => { engine.dispose(); forgetLand(); document.body.replaceChildren(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

const seconds = (long: number) => vi.advanceTimersByTimeAsync(long * 1000)
async function open({ s = baseScale(vp) * 2, still = false, rise = null, hero = { lat: 0, lon: 0 } }: { s?: number; still?: boolean; rise?: Rise | null; hero?: { lat: number; lon: number } } = {}): Promise<void> {
  world = new OverlandWorld(PLACES)
  surface = document.createElement('div')
  surface.setPointerCapture = () => {}
  const [canvas, tags] = [document.createElement('canvas'), document.createElement('div')]
  surface.append(canvas, tags)
  document.body.append(surface)
  engine = createOverlandEngine({ surface, canvas, tagsHost: tags, globe, outlines: new Uint8Array(), world, callbacks, words: () => words, coveredRects: () => [], initialHero: hero, initialEye: rise ? undefined : { ...hero, s }, whole: !rise, rise })
  engine.setStill(still)
  engine.view({ layers: { ...FIRST_LAYERS, names: true }, moment: null, clouds: null, lightning: [] })
  if (!rise) await seconds(0.6)
}
const spot = (name: string) => world.get(name)!
/** What is seen in every picture for so long, or until something happens. */
async function watch(long: number, until: () => boolean = () => false): Promise<{ s: number; lat: number; lon: number }[]> {
  const seen = []
  for (let nth = 0; nth < long / (PICTURE_MS / 1000) && !until(); nth += 1) { await seconds(PICTURE_MS / 1000); seen.push({ ...engine.eye }) }
  return seen
}
const wheel = (deltaY: number, x = WIDE / 2, y = HIGH / 2) => surface.dispatchEvent(Object.assign(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, clientX: x, clientY: y })))

describe('the way down', () => {
  it('is one movement from the map right into what is seen there first', async () => {
    await open()
    const from = engine.eye.s, portrait = portraitOf('Here'), first = sight(portrait)
    engine.goIn(spot('Here'))
    // The village is made ready from now on, and not only once they are there.
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
    expect(callbacks.onDive).toHaveBeenLastCalledWith(true)
    expect(engine.diving!()).toBe(true)
    const landed = vi.fn()
    void engine.land!(portrait).then(landed)
    const seen = await watch(6, () => landed.mock.calls.length > 0)
    expect(landed).toHaveBeenCalledExactlyOnceWith(true)
    seen.forEach(({ s }, nth) => expect(s).toBeGreaterThanOrEqual(nth === 0 ? from : seen[nth - 1].s))
    expect(engine.eye.s).toBeCloseTo(first.zoom * PER_TILE, 6)
    expect(kmTo(engine.eye, onGlobe(portrait, first))).toBeLessThan(0.05)
    // He stands where he will stand down there.
    expect(kmTo(engine.hero, onGlobe(portrait, portrait.start))).toBeLessThan(0.05)
    expect(engine.hero.face).toBe('up')
  })

  it('goes on ever so slowly while the village is still being drawn, and then all the way', async () => {
    await open()
    engine.goIn(spot('Here'))
    const seen = await watch(3)
    const last = seen[seen.length - 1].s
    expect(last).toBeGreaterThan(closest(vp))
    expect(last).toBeLessThan(sight(portraitOf('Here')).zoom * PER_TILE)
    // It has not stopped for a single picture.
    seen.forEach(({ s }, nth) => { if (nth > 0) expect(s).toBeGreaterThan(seen[nth - 1].s) })
    const landed = vi.fn()
    void engine.land!(portraitOf('Here')).then(landed)
    await watch(6, () => landed.mock.calls.length > 0)
    expect(landed).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('waits above the clouds, so to speak, where the land below is not painted yet', async () => {
    pages.late = true
    await open({ s: vp.fit * 1.2 })
    engine.goIn(spot('Here'))
    await seconds(2)
    expect(engine.eye.s).toBeLessThan(baseScale(vp))
    pages.late = false
    const landed = vi.fn()
    void engine.land!(portraitOf('Here')).then(landed)
    await watch(12, () => landed.mock.calls.length > 0)
    expect(landed).toHaveBeenCalledExactlyOnceWith(true)
  }, 20_000)

  it('turns around halfway, back to where they were', async () => {
    await open()
    const from = { ...engine.eye }, landed = vi.fn()
    engine.goIn(spot('Here'))
    void engine.land!(portraitOf('Here')).then(landed)
    await seconds(0.8)
    expect(engine.eye.s).toBeGreaterThan(from.s * 1.2)
    engine.turnBack!()
    expect(engine.diving!()).toBe(false)
    await seconds(4)
    expect(landed).toHaveBeenCalledExactlyOnceWith(false)
    expect(engine.eye.s).toBeCloseTo(from.s, 6)
    expect(kmTo(engine.eye, from)).toBeLessThan(0.05)
    expect(callbacks.onDive).toHaveBeenLastCalledWith(false)
  })

  it('goes back up if nothing comes of it', async () => {
    await open()
    const from = engine.eye.s
    callbacks.onEnter.mockReturnValue(false)
    engine.goIn(spot('Here'))
    await seconds(4)
    expect(engine.diving!()).toBe(false)
    expect(engine.eye.s).toBeCloseTo(from, 6)
    expect(callbacks.onDive.mock.calls).toEqual([[true], [false]])
  })

  it('cannot be bent by anything that somebody does meanwhile', async () => {
    await open()
    engine.goIn(spot('Here'))
    engine.zoomStep(-1)
    engine.flyTo({ lat: 40, lon: 40 }, 32)
    engine.goIn(spot('Beside'))
    wheel(400)
    const landed = vi.fn()
    void engine.land!(portraitOf('Here')).then(landed)
    await watch(6, () => landed.mock.calls.length > 0)
    expect(landed).toHaveBeenCalledExactlyOnceWith(true)
    expect(callbacks.onEnter).toHaveBeenCalledOnce()
  })

  it('is no way at all for whoever wants no motion', async () => {
    await open({ still: true })
    const { s } = engine.eye
    engine.goIn(spot('Here'))
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
    expect(callbacks.onDive).not.toHaveBeenCalled()
    expect(engine.eye.s).toBe(s)
  })
})

describe('the wheel', () => {
  it('goes on into the village that it is over, past the closest view of the map', async () => {
    await open({ s: closest(vp) })
    for (let nth = 0; nth < 12 && callbacks.onEnter.mock.calls.length === 0; nth += 1) { wheel(-120); await seconds(0.1) }
    expect(callbacks.onEnter).toHaveBeenCalledExactlyOnceWith(spot('Here').place, spot('Here'))
    expect(callbacks.onNews).not.toHaveBeenCalled()
    expect(engine.diving!()).toBe(true)
  })

  it('asks once more over open land, where it would pitch a camp', async () => {
    await open({ s: closest(vp), hero: { lat: 3, lon: 9 } })
    for (let nth = 0; nth < 6; nth += 1) { wheel(-120); await seconds(0.1) }
    expect(callbacks.onNews).toHaveBeenCalledWith('once more')
    expect(callbacks.onEnter).not.toHaveBeenCalled()
  })
})

describe('what is likely to come next', () => {
  it('is said before somebody goes there, the place that they are close to first', async () => {
    await open({ s: closest(vp) })
    const [near] = callbacks.onNear.mock.calls[callbacks.onNear.mock.calls.length - 1] as [{ place: OverlandPlace }[]]
    expect(near[0]).toBe(spot('Here'))
  })

  it('is on the map already for whoever goes there, and forgotten again when they are far away', async () => {
    await open()
    expect(engine.portrays!('Here')).toBe(false)
    engine.portray!(portraitOf('Here'))
    expect(engine.portrays!('Here')).toBe(true)
    engine.forget!()
    expect(engine.portrays!('Here')).toBe(false)
  })
})

describe('the way up', () => {
  const risen = (): Rise => { const portrait = portraitOf('Here'); return { portrait, sight: { ...sight(portrait), x: 200, y: 250 }, hero: { x: 210, y: 260 } } }

  it('begins with exactly what they saw last, and ends above the place on the map', async () => {
    const rise = risen()
    await open({ rise })
    expect(engine.eye.s).toBeCloseTo(rise.sight.zoom * PER_TILE, 6)
    expect(kmTo(engine.eye, onGlobe(rise.portrait, rise.sight))).toBeLessThan(0.05)
    expect(kmTo(engine.hero, onGlobe(rise.portrait, rise.hero))).toBeLessThan(0.05)
    expect(engine.diving!()).toBe(false)
    const seen = await watch(6, () => callbacks.onDive.mock.calls.length > 0)
    seen.forEach(({ s }, nth) => { if (nth > 0) expect(s).toBeLessThanOrEqual(seen[nth - 1].s) })
    expect(callbacks.onDive).toHaveBeenCalledExactlyOnceWith(false)
    expect(engine.eye.s).toBeCloseTo(landingScale(vp), 6)
    // He stands beside the houses again, and the map goes along with him.
    expect(kmTo(engine.hero, spot('Here').place) / 15).toBeLessThan(3)
    expect(kmTo(engine.eye, engine.hero)).toBeLessThan(0.5)
  })

  it('finds the land as it was when they went down', async () => {
    await open()
    const asked = pages.asked
    expect(asked).toBeGreaterThan(0)
    engine.goIn(spot('Here'))
    void engine.land!(portraitOf('Here'))
    await seconds(4)
    engine.dispose()
    await open({ rise: risen() })
    await seconds(3)
    expect(pages.asked).toBe(asked)
  })

  it('takes up whatever somebody wanted meanwhile once it is over', async () => {
    await open({ rise: risen() })
    engine.flyGlobe()
    await seconds(0.3)
    expect(engine.eye.s).toBeGreaterThan(baseScale(vp))
    await seconds(7)
    expect(engine.eye.s).toBeCloseTo(vp.fit, 6)
  }, 20_000)
})
