import { expect, it } from 'vitest'
import { thunderFrom } from './weather'

const RAD = Math.PI / 180

it('finds where lightning has struck, and gathers what is close together', () => {
  // One degree for each cell.
  const [width, height] = [360, 180], pixels = new Uint8ClampedArray(width * height * 4)
  const strike = (lat: number, lon: number, green: number) => pixels.set([255, green, 0, 255], ((89 - lat) * width + lon + 180) * 4)
  strike(11, 24, 255); strike(10, 25, 0)
  strike(-33, 150, 204)
  const thunder = thunderFrom(pixels, width, height)
  expect(thunder).toHaveLength(2)
  const [congo, sydney] = thunder
  // It lies between the two spots that were struck.
  expect(Math.asin(congo.z) / RAD).toBeCloseTo(11, 0)
  expect(Math.atan2(congo.y, congo.x) / RAD).toBeCloseTo(25, 0)
  // It is told by the worst of it: red is where most of them are.
  expect(congo.often).toBe(1)
  expect(sydney.often).toBeCloseTo(0.2)
  expect(Math.asin(sydney.z) / RAD).toBeCloseTo(-32.5)
  expect(Math.atan2(sydney.y, sydney.x) / RAD).toBeCloseTo(150.5)
})

it('has none in a clear picture', () => { expect(thunderFrom(new Uint8ClampedArray(8 * 4 * 4), 8, 4)).toEqual([]) })
