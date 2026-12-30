import { describe, expect, it } from 'vitest'
import { FOLK, GROUND, HOURS, lightAt, litGround, litSprite, mirrored, thinned } from '../garden/stage-light'
import { BED, bedOf, bulbsOf, gardenLand, littleOf, potOf, stakeOf, stripOf, windowsOf, type Plot } from './garden'
import { bramblesOf } from './garden-hedge'
import { SKIES, cloudOf, moonOf, skyOf, starsOf, sunOf } from './garden-sky'
import { gardenTool } from './garden-tools'
import { CLEAR, RAMPS, channels } from './palette'
import type { Sprite } from './pixels'
import { LEAVES, PLANTS, plantOf } from './plants'

const PLOT: Plot = { width: 217, height: 180, sky: 40, rows: [70, 105, 140, 175], apart: 35, bed: 70, hedge: 18 }
const tones = ({ data }: Sprite) => [...data].join(' ')
const inked = ({ data }: Sprite) => data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
const brightness = ({ data }: Sprite) => {
  let sum = 0
  for (const tone of data) { const [r, g, b] = channels(tone); sum += r + g + b }
  return sum / data.length / 765
}

describe('the ground of the garden', () => {
  const land = gardenLand(PLOT, true)

  it('covers everything below the hills, and leaves the sky open', () => {
    const { width, height, sky } = PLOT
    for (let y = sky; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      if (land.data[y * width + x] >>> 24 !== 255) throw new Error(`Nothing at ${x} ${y}`)
    }
    expect(land.data.subarray(0, width * 4).some(tone => tone !== CLEAR)).toBe(false)
  })
  it('has the way of the beetles worn into it only at night', () => { expect(tones(land)).not.toBe(tones(gardenLand(PLOT, false))) })
  it('has its lights inside of the picture', () => {
    for (const { x, y } of [...windowsOf(PLOT), ...bulbsOf(PLOT)]) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(PLOT.width); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(PLOT.sky + 4)
    }
  })
  it('gets dark until the king comes, and light again after him, with lamps that throw some of it back', () => {
    const [dusk, night, deep, dawn, day] = HOURS.map(hour => brightness(litGround(land, GROUND[hour], [])))
    expect(dusk).toBeGreaterThan(night); expect(night).toBeGreaterThan(deep); expect(dawn).toBeGreaterThan(night * 1.15)
    expect(day).toBeGreaterThan(night * 1.4)
    expect(brightness(litGround(land, GROUND.night, [{ x: 60, y: 100, reach: 40, much: 1 }]))).toBeGreaterThan(night)
    // Whoever moves on it is never as dark as it is.
    for (const hour of ['night', 'deep'] as const) {
      expect(brightness(litSprite(land, FOLK[hour]))).toBeGreaterThan(brightness(litSprite(land, GROUND[hour])) * 1.3)
    }
    expect(lightAt(GROUND, 0.5).by[0]).toBeCloseTo((GROUND.dusk.by[0] + GROUND.night.by[0]) / 2)
  })
  it('has brambles in each row, one behind whoever comes out and one before them', () => {
    const all = bramblesOf(PLOT)
    for (let row = 0; row < PLOT.rows.length; row += 1) expect(all.filter(one => one.row === row).map(({ before }) => before).sort()).toEqual([false, true])
  })
})

it('has something for every hour of the sky', () => {
  for (const hour of HOURS) expect(skyOf(40, 30, SKIES[hour]).data.every(tone => tone >>> 24 === 255)).toBe(true)
  expect(starsOf(217, 40).length).toBeGreaterThan(20)
  for (const art of [moonOf(), sunOf(), cloudOf(3), bedOf(), stripOf(80), stakeOf(true), stakeOf(false), potOf('large'), potOf('small'), littleOf(1)]) {
    expect(inked(art)).toBeGreaterThan(20)
  }
  expect(bedOf().width).toBe(BED.width)
  expect(inked(thinned(moonOf(), 0.5)) / inked(moonOf())).toBeCloseTo(0.5, 0)
  expect(tones(mirrored(mirrored(sunOf())))).toBe(tones(sunOf()))
})

describe('what grows there', () => {
  const steps = [0, 1, 2, 3, 4] as const
  it('is another plant for each kind, at every step, and grows', () => {
    expect(PLANTS).toBeGreaterThanOrEqual(8)
    expect(new Set(Array.from({ length: PLANTS }, (_, seed) => tones(plantOf(seed, 4).art))).size).toBe(PLANTS)
    for (let seed = 0; seed < PLANTS; seed += 1) {
      const grown = steps.map(step => plantOf(seed, step)), high = grown.map(({ y, top }) => y - top.y)
      expect(new Set(grown.map(({ art }) => tones(art))).size).toBe(steps.length)
      expect(high[1]).toBeGreaterThan(high[0]); expect(high[4]).toBeGreaterThan(high[2]); expect(high[4]).toBeGreaterThan(15)
      for (const { art, x, y } of grown) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(art.width); expect(y).toBeLessThanOrEqual(art.height) }
    }
  })
  it('gets less with every leaf that is eaten, until only a stump is there', () => {
    for (let seed = 0; seed < PLANTS; seed += 1) for (const step of steps) {
      const left = Array.from({ length: LEAVES + 1 }, (_, leaves) => plantOf(seed, step, leaves).art)
      expect(new Set(left.map(tones)).size).toBeGreaterThan(step === 0 ? 3 : 2)
      expect(inked(left[3])).toBeGreaterThan(inked(left[1]))
      if (step > 1) expect(left[0].height).toBeLessThan(left[3].height)
    }
  })
  it('can be drawn large, in pixels of the same size', () => {
    const [small, large] = [plantOf(3, 4), plantOf(3, 4, LEAVES, 2.3)]
    expect(large.art.height / small.art.height).toBeCloseTo(2.3, 0)
    expect(large.art.data.includes(RAMPS.black[1])).toBe(true)
  })
})

it('has a picture for each thing that Skelly works with, all of one size', () => {
  const all = (['slingshot', 'megaphone', 'watering'] as const).map(gardenTool)
  expect(new Set(all.map(tones)).size).toBe(3)
  expect(new Set(all.map(({ width, height }) => `${width} ${height}`)).size).toBe(1)
})
