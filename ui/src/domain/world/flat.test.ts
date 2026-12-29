import { expect, it } from 'vitest'
import { WIDE, fromSheet, lineAt, onSheet } from './flat'

const SPOTS = [[0, 11], [0, 0], [51.5, -0.1], [-33.9, 151.2], [66, -168], [-54.8, -68.3], [35.7, 139.7], [89, 100], [-89, -120]] as const

it('finds every place again where it has put it', () => {
  for (const [lat, lon] of SPOTS) {
    const { x, y } = onSheet({ lat, lon }), back = fromSheet(x, y)
    expect(back?.lat).toBeCloseTo(lat, 6)
    expect(back?.lon).toBeCloseTo(lon, 6)
  }
  expect(onSheet({ lat: 0, lon: 11 })).toEqual({ x: 0.5, y: 0.5 })
  expect(onSheet({ lat: 90, lon: 11 }).y).toBeCloseTo(0, 9)
  expect(onSheet({ lat: -90, lon: 11 }).y).toBeCloseTo(1, 9)
})

it('puts a place where others do who draw the same sheet', () => {
  // The example of PROJ [@proj_eqearth2026], on a globe with a radius of 1.
  const { x, y } = onSheet({ lat: 47, lon: 11 + 122 }), top = 1.3173628
  expect((x - 0.5) * 2 * top * WIDE).toBeCloseTo(1.55, 2)
  expect((0.5 - y) * 2 * top).toBeCloseTo(0.89, 2)
})

it('has round sides with nothing beside them, twice as wide as it is high', () => {
  expect(WIDE).toBeCloseTo(2.0546, 3)
  expect(lineAt(0.5).half).toBeCloseTo(0.5, 9)
  expect(lineAt(0).half).toBeLessThan(0.31)
  expect(fromSheet(0.02, 0.05)).toBeNull()
  expect(fromSheet(0.5, 1.2)).toBeNull()
  expect(fromSheet(0.001, 0.5)).not.toBeNull()
})

it('shows all land as large as it is', () => {
  // A small square of the globe, and what it takes on the sheet, measured by its corners.
  const share = (lat: number, lon: number) => {
    const step = 0.01, at = (up: number, over: number) => { const { x, y } = onSheet({ lat: lat + up * step, lon: lon + over * step }); return [x * WIDE, y] }
    const [a, b, c] = [at(0, 0), at(0, 1), at(1, 0)]
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / Math.cos((lat + step / 2) * Math.PI / 180)
  }
  const middle = share(0, 11)
  for (const [lat, lon] of [[30, -100], [60, 25], [-45, 170], [75, -40], [-20, 47]]) expect(share(lat, lon) / middle).toBeCloseTo(1, 3)
})
