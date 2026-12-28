import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { darkness, isWinter, moonOverhead, starTime, sunHeight, sunOverhead } from './sun'

const at = (time: string) => new Date(time)
const KYOTO = { lat: 35.01, lon: 135.77 }

/** Checked against published almanac times, so a wrong sign cannot pass as a season. */
describe('where the sun is', () => {
  it('stands over the tropics at the solstices and the equator at the equinoxes', () => {
    expect(sunOverhead(at('2026-06-21T08:24:00Z')).lat).toBeCloseTo(23.44, 1)
    expect(sunOverhead(at('2026-12-21T20:50:00Z')).lat).toBeCloseTo(-23.44, 1)
    expect(Math.abs(sunOverhead(at('2026-03-20T14:46:00Z')).lat)).toBeLessThan(0.1)
    expect(Math.abs(sunOverhead(at('2026-09-23T00:05:00Z')).lat)).toBeLessThan(0.1)
  })

  it('runs ahead of the clock in November and behind it in February', () => {
    // The sun crosses Greenwich 16.4 minutes early, or 14.2 late: a degree is 4 minutes.
    expect(sunOverhead(at('2026-11-03T12:00:00Z')).lon).toBeCloseTo(-4.1, 0)
    expect(sunOverhead(at('2026-02-11T12:00:00Z')).lon).toBeCloseTo(3.55, 0)
  })

  it('stands at its own height over each place', () => {
    expect(sunHeight(KYOTO.lat, KYOTO.lon, at('2026-06-21T02:58:00Z'))).toBeCloseTo(90 - 35.01 + 23.44, 0)
    expect(sunHeight(51.5, 0, at('2026-12-21T11:58:00Z'))).toBeCloseTo(90 - 51.5 - 23.44, 0)
    // Sunrise on the equator at an equinox.
    expect(Math.abs(sunHeight(0, 0, at('2026-03-20T06:07:00Z')))).toBeLessThan(0.5)
  })

  it('has the moon beside the sun when it is new, and across from it when it is full', () => {
    const apart = (time: string) => {
      const [sun, moon] = [sunOverhead(at(time)), moonOverhead(at(time))], turn = Math.PI / 180
      return Math.acos(Math.sin(sun.lat * turn) * Math.sin(moon.lat * turn) + Math.cos(sun.lat * turn) * Math.cos(moon.lat * turn) * Math.cos((sun.lon - moon.lon) * turn)) / turn
    }
    for (const full of ['2026-08-28T04:18:00Z', '2026-12-24T01:28:00Z']) expect(apart(full), full).toBeGreaterThan(172)
    for (const dark of ['2026-08-12T17:37:00Z', '2026-12-09T00:52:00Z']) expect(apart(dark), dark).toBeLessThan(8)
    // Two of those were an eclipse, of the sun and of the moon.
    expect(apart('2026-08-12T17:46:00Z')).toBeLessThan(2.5)
  })

  it('turns the stars once a day, and four minutes further', () => {
    expect(starTime(at('2000-01-01T12:00:00Z'))).toBeCloseTo(280.46, 1)
    const [today, tomorrow] = [starTime(at('2026-06-21T00:00:00Z')), starTime(at('2026-06-22T00:00:00Z'))]
    expect((tomorrow - today + 360) % 360).toBeCloseTo(0.9856, 3)
  })

  it('turns day into night gradually, with no step at sunset', () => {
    expect(darkness(40)).toBe(0)
    expect(darkness(-20)).toBe(1)
    let last = 0
    for (let height = 10; height >= -12; height -= 0.25) {
      const dark = darkness(height)
      expect(dark).toBeGreaterThanOrEqual(last)
      expect(dark - last).toBeLessThan(0.03)
      last = dark
    }
  })

  // The clock on a village comes from its region, the light from its position.
  it.each(worldCatalog.regions.regions.map(region => [region.id, region] as const))('goes with the clocks of %s', (_, { time_zone: timeZone, coordinates }) => {
    const minutes = (time: Date) => {
      const parts = new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(time)
      return Number(parts.find(part => part.type === 'hour')!.value) * 60 + Number(parts.find(part => part.type === 'minute')!.value)
    }
    for (const time of [at('2026-01-10T00:00:00Z'), at('2026-07-10T00:00:00Z')]) {
      const ahead = (((minutes(time) / 60 - coordinates.lon / 15) % 24) + 36) % 24 - 12
      // Summer time in Galicia is as far from the sun as any clock on the map.
      expect(Math.abs(ahead)).toBeLessThan(2.6)
    }
  })

  it('puts winter in January north of the equator and in July south of it', () => {
    const [january, july] = [at('2026-01-10T12:00:00Z'), at('2026-07-10T12:00:00Z')]
    expect([isWinter(46.8, january), isWinter(46.8, july)]).toEqual([true, false])
    expect([isWinter(-33.4, january), isWinter(-33.4, july)]).toEqual([false, true])
  })
})
