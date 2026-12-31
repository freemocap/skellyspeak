import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { CLEAR } from './palette'
import { pigeon, type PigeonPose } from './pigeons'
import { squareOf, streetOf } from './square'

const SHAPE = { width: 270, height: 390, ground: 102, edges: [141, 218, 295], riser: 11, places: [36, 102, 168, 234].map(x => ({ x, row: 0 })) }

describe.each(worldCatalog.regions.regions.map(region => [region.id, region.look] as const))('the square of %s', (_, look) => {
  const street = streetOf(look, 5), { town, glow, lamps, smoke } = squareOf(SHAPE, look, 5, street), { width, height, data } = town

  it('has solid ground from the houses to the lower edge, and sky over them', () => {
    expect([width, height]).toEqual([SHAPE.width, SHAPE.height])
    expect(data.subarray(SHAPE.ground * width).every(tone => tone >>> 24 === 255)).toBe(true)
    expect(data.subarray(0, width * 4).some(tone => tone === CLEAR)).toBe(true)
  })

  it('has light in its windows and lamps, and nowhere else', () => {
    const shines = glow.data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
    expect(shines).toBeGreaterThan(300); expect(shines).toBeLessThan(width * SHAPE.ground / 2)
    expect(glow.data.every((tone, n) => tone === CLEAR || data[n] !== CLEAR)).toBe(true)
    expect(lamps.length).toBeGreaterThan(0)
    // Nobody seems to have a lamp on their head.
    for (const { x } of lamps) for (const place of SHAPE.places) expect(Math.abs(place.x - x)).toBeGreaterThan(20)
    if (!look.chimneys) expect(smoke).toEqual([])
  })

  it('has every step stand out from the ground before and behind it', () => {
    const light = (y: number) => { const row = data.subarray(y * width, (y + 1) * width); return row.reduce((sum, tone) => sum + (tone & 255) + ((tone >> 8) & 255) + ((tone >> 16) & 255), 0) / width / 3 }
    for (const edge of SHAPE.edges) { expect(light(edge)).toBeGreaterThan(light(edge + 5) + 25); expect(light(edge + 30)).toBeGreaterThan(light(edge + 5) + 12) }
  })

  it('keeps its houses when the picture gets another size', () => {
    const wider = squareOf({ ...SHAPE, width: 420, places: [] }, look, 5, street).town, from = (wider.width - width) / 2
    // Walls and roofs are the same in the middle of it. Only the hills behind them are not.
    const same = Array.from({ length: 40 }, (_, y) => Array.from({ length: 60 }, (_, x) => [data[(y + 55) * width + 105 + x], wider.data[(y + 55) * wider.width + from + 105 + x]])).flat()
    expect(same.filter(([one, other]) => one === other).length / same.length).toBeGreaterThan(0.7)
  })
})

it('has pigeons that walk, pick and fly, to both sides', () => {
  const poses: PigeonPose[] = ['stands', 'steps', 'picks', 'up', 'down'], all = poses.flatMap(pose => [false, true].map(left => pigeon(pose, left)))
  expect(new Set(all.map(({ width, height, data }) => `${width} ${height} ${data.join()}`)).size).toBe(all.length)
})
