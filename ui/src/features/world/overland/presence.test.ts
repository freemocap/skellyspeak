import { describe, expect, it } from 'vitest'
import { DEG, KM } from '../../../domain/world/land'
import { baseScale, measureViewport } from './camera'
import { Presence, extentOf, type Look } from './presence'
import { OverlandWorld, type OverlandPlace, type OverlandSpot } from './state'

const place = (id: string, lat: number, lon: number, more: Partial<OverlandPlace> = {}): OverlandPlace => ({ id, name: id, village: true, lat, lon, icon: null, known: '', who: '', gives: '', landing: false, ...more })
const vp = measureViewport(1280, 800, 1), base = baseScale(vp)
/** A country with one city of eight million people, and villages every forty kilometers all around it. */
const country = () => new OverlandWorld([
  place('city', 40, 0, { city: 1, people: 8000 }),
  ...Array.from({ length: 21 * 21 }, (_, n) => [Math.floor(n / 21) - 10, n % 21 - 10]).filter(([row, column]) => row !== 0 || column !== 0).map(([row, column]) => place(`v${row}:${column}`, 40 + row * 0.36, column * 0.47, { people: 5 })),
])
const look = (close: number, more: Partial<Look> = {}): Look => ({ vp, eye: { lat: 40, lon: 0, s: base * close }, base, grid: 3, first: [null, null], hero: null, lit: () => true, ...more })
const pictured = (presence: Presence) => presence.seen.filter(({ s }) => presence.picture(s) > 0.5).map(({ s }) => s)
const shown = (world: OverlandWorld, at: Look) => { const presence = new Presence(world); presence.choose(at); presence.tick(0, true, () => true); return presence }

describe('what is on the map', () => {
  it('shows only the largest cities from space, and villages from close by', () => {
    const world = country(), far = shown(world, look(0.04)), near = shown(world, look(1))
    expect(far.seen.map(({ s }) => s.place.id)).toEqual(['city'])
    expect(near.seen.length).toBeGreaterThan(100)
    // A capital has its star from everywhere.
    expect(shown(new OverlandWorld([place('capital', 40, 0, { capital: true })]), look(0.03)).seen).toHaveLength(1)
  })

  it('lets lights grow as one comes closer, without a jump', () => {
    const world = country(), presence = shown(world, look(1)), village = presence.seen.find(({ s }) => s.place.id === 'v3:3')!, city = presence.seen.find(({ s }) => s.place.id === 'city')!
    let before = 0
    for (let close = 0.3; close < 1.2; close += 0.01) {
      const light = presence.light(village, close, 9)
      expect(light).toBeGreaterThanOrEqual(before)
      expect(light - before).toBeLessThan(0.08)
      before = light
    }
    expect(presence.light(village, 0.32, 9)).toBe(0)
    expect(before).toBe(1)
    // The globe is a marble from as far away as one can get, and there are no lights on it.
    expect(presence.light(city, 0.024, 1)).toBe(1)
    expect(presence.light(city, 0.006, 0.26)).toBe(0)
  })

  it('never has more pictures than there is room for, and the city has one of them', () => {
    const world = country()
    for (const close of [0.4, 0.7, 1, 1.5, 2.5]) {
      const at = look(close), presence = shown(world, at), all = pictured(presence), scale = at.eye.s / KM * DEG
      expect(all.map(s => s.place.id)).toContain('city')
      const spots = all.map(s => ({ x: s.place.lon * Math.cos(40 * Math.PI / 180) * scale, y: -s.place.lat * scale }))
      spots.forEach((one, n) => { for (const other of spots.slice(n + 1)) expect(Math.abs(one.x - other.x) > 190 || Math.abs(one.y - other.y) > 115).toBe(true) })
      const onScreen = spots.filter(({ x, y }) => Math.abs(x) < 640 && Math.abs(y + 40 * scale) < 400)
      expect(onScreen.length).toBeLessThan(40)
      // Whatever has none is a light until there is room for it.
      expect(presence.seen.length).toBeGreaterThanOrEqual(all.length)
    }
  })

  it('lets a picture come little by little, and only once it was drawn', () => {
    const world = country(), presence = new Presence(world), at = look(1)
    const city = world.get('city')!, drawn = new Set<OverlandSpot>()
    presence.choose(at)
    presence.tick(0.016, false, () => false)
    expect(presence.picture(city)).toBe(0)
    expect(presence.moving).toBe(true)
    const steps: number[] = []
    for (let n = 0; n < 40; n += 1) { presence.tick(0.016, false, s => { drawn.add(s); return true }); steps.push(presence.picture(city)) }
    expect(steps[0]).toBeLessThan(0.05)
    steps.slice(1).forEach((much, n) => { expect(much).toBeGreaterThanOrEqual(steps[n]); expect(much - steps[n]).toBeLessThan(0.1) })
    expect(steps.at(-1)).toBe(1)
    expect(presence.moving).toBe(false)
    // Nobody draws what nobody sees.
    expect(drawn.size).toBeLessThan(presence.seen.length)
  })

  it('goes on with the same pictures while somebody walks on', () => {
    const world = country(), presence = shown(world, look(1)), before = new Set(pictured(presence))
    presence.choose(look(1, { eye: { lat: 40.4, lon: 0.6, s: base } }))
    presence.tick(0, true, () => true)
    const after = pictured(presence), kept = after.filter(s => before.has(s))
    expect(kept.length / after.length).toBeGreaterThan(0.85)
  })

  it('has a picture of what somebody has pressed, and of whatever Skelly comes to', () => {
    const world = country(), city = world.get('city')!, beside = world.get('v0:1')!, pressed = world.get('v1:0')!
    const usual = pictured(shown(world, look(1)))
    expect(usual).toContain(city)
    for (const other of [beside, pressed]) expect(usual).not.toContain(other)
    // And nobody loses theirs for that.
    expect(pictured(shown(world, look(1, { hero: beside.place })))).toEqual(expect.arrayContaining([...usual, beside]))
    expect(pictured(shown(world, look(1, { first: [pressed, null] })))).toEqual(expect.arrayContaining([...usual, pressed]))
    // It may be pressed from farther away than its picture would show.
    expect(pictured(shown(world, look(0.4, { first: [pressed, null] })))).toContain(pressed)
  })

  it('knows how large a picture is going to be before there is one', () => {
    const world = country(), [city, village] = [world.get('city')!, world.get('v1:1')!]
    expect(extentOf(city)[0]).toBeGreaterThan(extentOf(village)[0] * 2)
  })
})
