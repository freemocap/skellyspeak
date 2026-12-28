import { expect, it } from 'vitest'
import { planetsAt, type PlanetId } from './planets'

/** Right ascension and declination in degrees as JPL's Horizons gives them (geocentric, J2000; asked on 26 December 2026). */
const HORIZONS: Readonly<Record<string, Readonly<Record<PlanetId, readonly [number, number]>>>> = {
  '2002-09-27T12:00:00Z': { mercury: [183.29161, -4.34656], venus: [218.07118, -21.27168], mars: [169.72854, 5.63204], jupiter: [134.08737, 17.76347], saturn: [88.77931, 22.1287], uranus: [327.96939, -13.76767], neptune: [310.70748, -18.13123] },
  '2026-12-27T00:00:00Z': { mercury: [271.73138, -24.76914], venus: [226.70348, -14.06062], mars: [161.57843, 11.15166], jupiter: [148.87812, 13.59665], saturn: [8.12701, 0.81165], uranus: [60.01782, 20.43484], neptune: [1.73357, -0.7539] },
  '2039-07-31T00:00:00Z': { mercury: [110.58846, 19.01082], venus: [141.12446, 9.07612], mars: [57.15404, 19.01881], jupiter: [156.17308, 10.95607], saturn: [176.64837, 3.77763], uranus: [121.32448, 20.8482], neptune: [31.45349, 10.89252] },
}
const RAD = Math.PI / 180
type Way = { x: number; y: number; z: number }
const apart = (a: Way, b: Way) => Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) / RAD

it.each(Object.entries(HORIZONS))('has the planets where they really were at %s', (moment, places) => {
  for (const planet of planetsAt(new Date(moment))) {
    const [right, up] = places[planet.id].map(degrees => degrees * RAD)
    const really = { x: Math.cos(up) * Math.cos(right), y: Math.cos(up) * Math.sin(right), z: Math.sin(up) }
    expect(apart(planet, really), planet.id).toBeLessThan(0.25)
  }
})

it('brings Jupiter and Saturn together on the longest night of 2020', () => {
  const [jupiter, saturn] = ['jupiter', 'saturn'].map(id => planetsAt(new Date('2020-12-21T18:00:00Z')).find(planet => planet.id === id)!)
  expect(apart(jupiter, saturn)).toBeLessThan(0.3)
})
