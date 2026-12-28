import { describe, expect, it } from 'vitest'
import { DEG, kmTo, type At } from '../../../domain/world/land'
import { AROUND, RUNS, isAfloat, layOver, paceFrom, placeAt, setOff, stepJourney, untilSeen, whereabouts, type Journey } from './journey'

const oaxaca: At = { lat: 17.06, lon: -96.72 }, kyoto: At = { lat: 35.01, lon: 135.77 }, puebla: At = { lat: 19.04, lon: -98.2 }, lima: At = { lat: -12.05, lon: -77.04 }
const degrees = (a: At, b: At) => kmTo(a, b) / DEG
const PICTURE = 1 / 60

interface Moment { at: At; pace: number; gone: number }
/** Lets him go until he is there, and says where he was in every picture. */
function goes(way: Journey, most: number, unseen: (way: Journey) => number = () => 0): { long: number; seen: Moment[] } {
  const seen: Moment[] = [{ at: whereabouts(way), pace: 0, gone: 0 }]
  for (let nth = 1; nth < 3000; nth += 1) {
    const done = stepJourney(way, PICTURE, most, unseen(way)), at = whereabouts(way)
    seen.push({ at, pace: kmTo(seen[seen.length - 1].at, at) / PICTURE, gone: way.gone })
    if (done) return { long: nth * PICTURE, seen }
  }
  throw new Error('He never gets there.')
}

describe('his way over the ground', () => {
  it('is the shortest one, and ends exactly where he was sent', () => {
    const way = setOff(oaxaca, kyoto), { seen } = goes(way, AROUND)
    for (const { at } of seen) expect(degrees(oaxaca, at) + degrees(at, kyoto)).toBeCloseTo(degrees(oaxaca, kyoto), 1)
    expect(seen[seen.length - 1].at).toEqual(kyoto)
    expect(way.far).toBeCloseTo(kmTo(oaxaca, kyoto), 0)
  })

  it('takes about a second when it is short, and never longer than six', () => {
    const [near, far] = [goes(setOff(oaxaca, { lat: 25, lon: -101 }), AROUND).long, goes(setOff({ lat: 0, lon: 0 }, { lat: 3, lon: 179 }), AROUND).long]
    expect(near).toBeGreaterThan(0.6)
    expect(near).toBeLessThan(1.3)
    expect(far).toBeGreaterThan(4)
    expect(far).toBeLessThan(6)
    // The same on the map one walks on: a few steps, and from one edge of the picture to the other.
    expect(goes(setOff(oaxaca, { lat: 17.06, lon: -95.7 }), RUNS).long).toBeLessThan(1.3)
    expect(goes(setOff(oaxaca, { lat: 17.06, lon: -91.1 }), RUNS).long).toBeLessThan(3.6)
  })

  it('begins softly, ends softly, and never jumps', () => {
    for (const [to, most] of [[kyoto, AROUND], [lima, AROUND], [puebla, RUNS]] as const) {
      const { seen } = goes(setOff(oaxaca, to), most), top = Math.max(...seen.map(({ pace }) => pace))
      expect(seen[1].pace).toBeLessThan(top * 0.12)
      expect(seen[seen.length - 2].pace).toBeLessThan(top * 0.25)
      for (let nth = 1; nth < seen.length - 1; nth += 1) expect(Math.abs(seen[nth + 1].pace - seen[nth].pace)).toBeLessThan(top * 0.12)
    }
  })

  it('hurries as fast as it looks right from where somebody looks', () => {
    const paces = [0, 0.2, 0.4, 0.6, 0.8, 1].map(paceFrom)
    expect(paces[0]).toBe(AROUND)
    expect(paces[5]).toBeCloseTo(RUNS, 6)
    // The closer somebody is, the fewer kilometers he makes, and the more of the picture he crosses.
    for (let nth = 1; nth < paces.length; nth += 1) { expect(paces[nth]).toBeLessThan(paces[nth - 1]); expect(paces[nth] * 39 ** 0.2).toBeGreaterThan(paces[nth - 1]) }
  })

  it('follows a trail where there is one', () => {
    const corner: At = { lat: 17.06, lon: -98.2 }, way = setOff(oaxaca, puebla, { by: [oaxaca, corner, puebla] }), { seen } = goes(way, RUNS)
    expect(way.far).toBeCloseTo(kmTo(oaxaca, corner) + kmTo(corner, puebla), 1)
    expect(Math.min(...seen.map(({ at }) => kmTo(at, corner)))).toBeLessThan(8)
    expect(seen[seen.length - 1].at).toEqual(puebla)
  })
})

describe('another course on the way', () => {
  it.each([['almost the same one', { lat: 30, lon: 120 }], ['to the side', lima], ['back again', puebla]])('leads on from where he is without a jump: %s', (_, to) => {
    const first = setOff(oaxaca, kyoto)
    for (let nth = 0; nth < 60; nth += 1) stepJourney(first, PICTURE, AROUND)
    const before = whereabouts(first)
    stepJourney(first, PICTURE, AROUND)
    const turn = whereabouts(first), pace = kmTo(before, turn)
    const next = setOff(turn, to, { now: first })
    expect(kmTo(whereabouts(next), turn)).toBeLessThan(0.001)
    // His next step is as long as the last one, and in the same direction. From then on he turns.
    stepJourney(next, PICTURE, AROUND)
    const after = whereabouts(next)
    expect(kmTo(turn, after)).toBeGreaterThan(pace * 0.7)
    expect(kmTo(turn, after)).toBeLessThan(pace * 1.3)
    expect(kmTo(before, after)).toBeGreaterThan(pace * 1.7)
    // In a tenth of a second he can stop and turn around, but not from one picture to the next.
    const { seen } = goes(next, AROUND)
    for (let nth = 1; nth < seen.length - 1; nth += 1) expect(Math.abs(seen[nth + 1].pace - seen[nth].pace)).toBeLessThan(pace / PICTURE * 0.2)
    expect(seen[seen.length - 1].at).toEqual(to)
  })
})

describe('land and water on his way', () => {
  /** An ocean between two continents, a strait before it and an island in it. */
  const wet = ({ lon }: At) => (lon > -30 && lon < 30 && !(lon > -2 && lon < 1)) || (lon > -41 && lon < -39)
  const crossing = (least: number) => { const way = setOff({ lat: 0, lon: -60 }, { lat: 0, lon: 60 }); layOver(way, wet, least); return way }

  it('are known before he sets off, without what is too small to be seen', () => {
    expect(crossing(500).over.map(one => one.wet)).toEqual([false, true, false])
    // From closer by there is more to be seen.
    expect(crossing(100).over.map(one => one.wet)).toEqual([false, true, false, true, false, true, false])
  })

  it('change at the coast, and he slows down for it', () => {
    const way = crossing(500), changes: { lon: number; pace: number }[] = []
    let [was, top] = [isAfloat(way), 0]
    for (let nth = 0; nth < 600 && !stepJourney(way, PICTURE, AROUND); nth += 1) {
      top = Math.max(top, way.pace)
      if (isAfloat(way) !== was) { was = !was; changes.push({ lon: whereabouts(way).lon, pace: way.pace }) }
    }
    expect(changes).toHaveLength(2)
    // He jumps just before it, so that he is in the air over the coast.
    expect(changes[0].lon).toBeGreaterThan(-37)
    expect(changes[0].lon).toBeLessThan(-29)
    expect(changes[1].lon).toBeGreaterThan(23)
    expect(changes[1].lon).toBeLessThan(31)
    for (const { pace } of changes) expect(pace).toBeLessThan(top * 0.8)
  })

  it('last long enough to be seen, however narrow they are, and he does not stop for them', () => {
    // A sea of 600 kilometers between two continents, and an island in it.
    const way = setOff({ lat: 0, lon: -20 }, { lat: 0, lon: 24 })
    layOver(way, ({ lon }) => (lon > 0 && lon < 5) || (lon > 9 && lon < 14), 400)
    expect(way.over.map(({ wet }) => wet)).toEqual([false, true, false, true, false])
    let [was, begun, nth, slowest] = [isAfloat(way), 0, 0, Infinity]
    const long: number[] = []
    while (!stepJourney(way, PICTURE, AROUND)) {
      nth += 1
      if (nth > 20 && way.far - way.gone > 900) slowest = Math.min(slowest, way.pace)
      if (isAfloat(way) !== was) { was = !was; long.push((nth - begun) * PICTURE); begun = nth }
    }
    expect(long).toHaveLength(4)
    for (const one of long.slice(1)) { expect(one).toBeGreaterThan(0.5); expect(one).toBeLessThan(0.9) }
    expect(slowest).toBeGreaterThan(AROUND * 0.15)
    expect(nth * PICTURE).toBeLessThan(4)
  })

  it('do not hold him up where he sets off', () => {
    const from = { lat: 0, lon: 0 }, to = { lat: 0, lon: 60 }, first = (coast: number) => {
      const way = setOff(from, to)
      layOver(way, ({ lon }) => lon > coast, 400)
      const was = way.over[0].wet
      let nth = 0
      while (isAfloat(way) === was && !stepJourney(way, PICTURE, AROUND)) nth += 1
      return { changes: way.changes, long: nth * PICTURE, parts: way.over.length }
    }
    // 500 kilometers of land before the sea: he is through in a moment.
    expect(first(4.5)).toMatchObject({ changes: false, parts: 2 })
    expect(first(4.5).long).toBeLessThan(0.45)
    // So little of it that he gets into his boat right away.
    expect(first(2)).toMatchObject({ changes: true, parts: 1 })
  })
})

describe('where nobody sees him', () => {
  it('knows how far it still is until somebody does', () => {
    const way = setOff({ lat: 0, lon: 170 }, { lat: 0, lon: 10 }), front = ({ lon }: At) => lon < 90
    expect(untilSeen(way, front)).toBeGreaterThan(kmTo({ lat: 0, lon: 170 }, { lat: 0, lon: 90 }) * 0.85)
    expect(untilSeen(way, front)).toBeLessThanOrEqual(kmTo({ lat: 0, lon: 170 }, { lat: 0, lon: 90 }))
    expect(untilSeen(way, () => true)).toBe(0)
    expect(untilSeen(way, () => false)).toBe(way.far)
    expect(placeAt(way, way.far)).toEqual({ lat: 0, lon: 10 })
  })

  it('he is quick, and comes into sight no faster than he runs', () => {
    const front = ({ lon }: At) => lon < 14, from = { lat: 10, lon: 120 }, to = { lat: 10, lon: 10 }
    const all = goes(setOff(from, to), RUNS).long, { long, seen } = goes(setOff(from, to), RUNS, way => untilSeen(way, front))
    expect(long).toBeLessThan(4)
    expect(long).toBeLessThan(all / 2)
    for (const { at, pace } of seen.slice(1)) if (at.lon < 13.5) expect(pace).toBeLessThan(RUNS * 1.7)
  })
})

describe('somebody who cannot wait', () => {
  it('has him there in time, from wherever he is', () => {
    for (const to of [puebla, kyoto]) {
      const way = setOff(oaxaca, to, { within: 0.55 }), { long, seen } = goes(way, RUNS)
      expect(long).toBeGreaterThan(0.5)
      expect(long).toBeLessThan(0.6)
      expect(seen[seen.length - 1].at).toEqual(to)
    }
  })
})
