import { expect, it } from 'vitest'
import { Glimmer, flicker } from './weather-painter'

it('lets a thundercloud glow now and then, softly, and dark in between', () => {
  for (const [nth, often] of [[3, 1], [8, 0.2], [21, 0.6]]) {
    const light = Array.from({ length: 12000 }, (_, step) => flicker(nth, often, step / 100))
    expect(Math.max(...light)).toBeGreaterThan(0.8)
    expect(Math.max(...light)).toBeLessThanOrEqual(1)
    expect(light.filter(one => one === 0).length / light.length).toBeGreaterThan(0.6)
    // It comes and goes. Nothing jumps from dark to bright.
    for (let step = 1; step < light.length; step += 1) expect(Math.abs(light[step] - light[step - 1])).toBeLessThan(0.15)
  }
})

it('lets only a few of them glow at once, however many there are', () => {
  for (const many of [40, 400, 1500]) {
    const lit = Array.from({ length: 300 }, (_, step) => { let glowing = 0; for (let nth = 0; nth < many; nth += 1) if (flicker(nth, (nth % 10) / 10, step * 0.7, many / 40) > 0.02) glowing += 1; return glowing })
    expect(lit.reduce((sum, one) => sum + one, 0) / lit.length).toBeLessThan(6)
    expect(lit.some(one => one > 0)).toBe(true)
  }
})

const at = { width: 120, height: 120, cx: 60, cy: 60, radius: 54, eye: { lat: 0, lon: 0 } }

it('lights up the clouds around where it strikes, and nothing on the far side', () => {
  const cloud = { x: 1, y: 0, z: 0, often: 1 }, glimmer = new Glimmer()
  // For whoever wants it still it glows all the time, and never brighter.
  const steady = Float32Array.from(glimmer.cast(at, [cloud], null)!)
  expect(steady[60 * 120 + 60]).toBeGreaterThan(0.3)
  expect(Math.max(...steady)).toBeLessThan(0.5)
  // Brightest in the middle, and dark all around it.
  expect(steady.indexOf(Math.max(...steady))).toBeGreaterThanOrEqual(59 * 120 + 59)
  expect(steady.indexOf(Math.max(...steady))).toBeLessThanOrEqual(60 * 120 + 60)
  expect(steady[60 * 120 + 72]).toBe(0)
  expect(steady.filter(one => one > 0).length).toBeLessThan(100)
  expect(glimmer.cast(at, [{ ...cloud, x: -1 }], null)).toBeNull()
  expect(glimmer.cast(at, [], 3)).toBeNull()
})

it('gives the light the ragged shape of a cloud, another one for each, and no hard edge', () => {
  // As large as somebody sees it who has come closer.
  const near = { ...at, radius: 600 }, glimmer = new Glimmer(), cloud = { x: 1, y: 0, z: 0, often: 1 }
  const far = { x: -1, y: 0, z: 0, often: 1 }
  const shape = (nth: number) => Float32Array.from(glimmer.cast(near, [...Array<typeof far>(nth).fill(far), cloud], null)!)
  const reach = (light: Float32Array, way: number) => { let out = 0; while (out < 60 && light[Math.round(60 + Math.sin(way) * out) * 120 + Math.round(60 + Math.cos(way) * out)] > 0.02) out += 1; return out }
  const first = shape(0), ways = Array.from({ length: 16 }, (_, nth) => reach(first, nth / 16 * Math.PI * 2))
  expect(Math.max(...ways) - Math.min(...ways)).toBeGreaterThan(5)
  expect(first.some((one, n) => Math.abs(one - shape(1)[n]) > 0.05)).toBe(true)
  for (let n = 1; n < first.length; n += 1) if (n % 120) expect(Math.abs(first[n] - first[n - 1])).toBeLessThan(0.1)
})
