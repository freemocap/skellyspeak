import { describe, expect, it } from 'vitest'
import { kmTo } from '../../../domain/world/land'
import { closest, measureViewport, type Camera } from './camera'
import { Dive, PER_TILE, partway } from './dive'

const vp = measureViewport(1280, 720, 1), phone = measureViewport(380, 760, 2.6)
const TOWN = { lat: 17.05, lon: -96.7 }
/** A second of it is sixty pictures. */
const DT = 1 / 60
interface Seen extends Camera { at: number }
function ride(dive: Dive, from: Camera, pace: (at: number) => number = () => 1, most = 30): Seen[] {
  const eye = { ...from }, seen: Seen[] = []
  for (let at = 0; !dive.done && at < most; at += DT) { dive.step(DT, eye, pace(at)); seen.push({ ...eye, at }) }
  return seen
}

describe('the way down into a village', () => {
  it.each([
    ['from right above it', vp, { ...TOWN, s: closest(vp) }],
    ['from a little beside it', vp, { lat: 17.6, lon: -95.8, s: 64 }],
    ['from the whole globe', vp, { lat: 10, lon: -60, s: vp.fit }],
    ['from the other side of the globe', vp, { lat: -30, lon: 100, s: 40 }],
    ['on a phone', phone, { lat: 17, lon: -97, s: 48 }],
  ] as const)('begins at what is to be seen and ends right in it, %s', (_, view, from) => {
    const seen = ride(new Dive(view, from, TOWN, PER_TILE * 3), from), last = seen[seen.length - 1]
    expect(kmTo(last, TOWN)).toBeLessThan(0.001)
    expect(last.s).toBeCloseTo(PER_TILE * 3, 6)
    expect(kmTo(seen[0], from)).toBeLessThan(200)
    expect(Math.abs(Math.log(seen[0].s / from.s))).toBeLessThan(0.12)
  })

  it('never jumps: no picture is much closer than the one before, or anywhere else', () => {
    for (const from of [{ ...TOWN, s: 128 }, { lat: 10, lon: -60, s: vp.fit }, { lat: -30, lon: 100, s: 40 }]) {
      const seen = ride(new Dive(vp, from, TOWN, PER_TILE * 3), from)
      let before: Camera = from
      for (const now of seen) {
        expect(Math.abs(Math.log(now.s / before.s)), `${now.at} s`).toBeLessThan(0.16)
        // Less than a tenth of the screen from one picture to the next.
        expect(kmTo(now, before) / 15 * before.s, `${now.at} s`).toBeLessThan(vp.width / 8)
        before = now
      }
    }
  })

  it('steps back first where the place is out of sight, and otherwise only comes closer', () => {
    const least = (from: Camera) => Math.min(...ride(new Dive(vp, from, TOWN, 960), from).map(({ s }) => s))
    expect(least({ ...TOWN, s: 128 })).toBeGreaterThanOrEqual(128)
    expect(least({ lat: -30, lon: 100, s: 40 })).toBeLessThan(20)
  })

  it('goes on more slowly while the village is being drawn, and does not stop', () => {
    const from = { ...TOWN, s: 64 }, [quick, slow] = [() => 1, (at: number) => at < 2 ? 0.3 : 1].map(pace => ride(new Dive(vp, from, TOWN, 960), from, pace))
    expect(slow.length).toBeGreaterThan(quick.length)
    slow.slice(1, -1).forEach(({ s }, nth) => expect(s).toBeGreaterThan(slow[nth].s))
  })

  it('says how long it is until it comes that close', () => {
    const from = { ...TOWN, s: 32 }, dive = new Dive(vp, from, TOWN, 960), eye = { ...from }
    const said = dive.until(400)
    let after = 0
    while (eye.s < 400) { dive.step(DT, eye, 1); after += DT }
    expect(Math.abs(after - said)).toBeLessThan(0.1)
    expect(dive.until(400)).toBeLessThan(0.05)
  })

  it('turns softly to where the village really lies, once that is known', () => {
    const from = { ...TOWN, s: 128 }, dive = new Dive(vp, from, TOWN, 960), eye = { ...from }, there = { lat: 17.07, lon: -96.68 }
    for (let nth = 0; nth < 40; nth += 1) dive.step(DT, eye, 1)
    const before = { ...eye }
    dive.head(there)
    dive.step(DT, eye, 1)
    expect(kmTo(before, eye) / 15 * eye.s).toBeLessThan(vp.width / 20)
    const seen = ride(dive, eye)
    expect(kmTo(seen[seen.length - 1], there)).toBeLessThan(0.001)
  })
})

it('ends as close as the village is seen, also when that is only known on the way', () => {
  const from = { ...TOWN, s: 64 }, dive = new Dive(vp, from, TOWN, 960), eye = { ...from }
  for (let nth = 0; nth < 40; nth += 1) dive.step(DT, eye, 1)
  const before = eye.s
  dive.head(TOWN, 640)
  dive.step(DT, eye, 1)
  // It goes on from where it was, and more softly than before.
  expect(Math.abs(Math.log(eye.s / before))).toBeLessThan(0.1)
  const seen = ride(dive, eye)
  expect(seen[seen.length - 1].s).toBeCloseTo(640, 6)
  seen.forEach(({ s }, nth) => { if (nth > 0) expect(Math.abs(Math.log(s / seen[nth - 1].s))).toBeLessThan(0.12) })
})

describe('the way up out of one', () => {
  it('begins where they stand and ends over the map', () => {
    const from = { ...TOWN, s: 960 }, seen = ride(new Dive(vp, from, TOWN, 64), from)
    seen.forEach(({ s }, nth) => { if (nth > 0) expect(s).toBeLessThanOrEqual(seen[nth - 1].s) })
    expect(seen[seen.length - 1].s).toBeCloseTo(64, 6)
  })
})

it('finds the middle between two spots, across the date line as well', () => {
  const middle = partway({ lat: 0, lon: 179.95 }, { lat: 0, lon: -179.95 }, 0.5)
  expect(Math.abs(middle.lon)).toBeCloseTo(180, 5)
})
