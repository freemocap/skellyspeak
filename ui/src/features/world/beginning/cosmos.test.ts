import { describe, expect, it } from 'vitest'
import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { arrange, outbreakOver } from './cosmos'

describe('the picture of the beginning', () => {
  // A desktop window, a small one, a wide one, a phone, and a phone with a long list on it.
  it.each([[493, 300, 70], [410, 280, 60], [820, 300, 60], [252, 561, 170], [252, 561, 420]])('has everybody in it at %i by %i, with %i of it covered', (w, h, below) => {
    const { him: { x, y, scale }, held } = arrange(w, h, below)
    const floor = h - below
    // His head, his ribs, and the hand with the little one.
    expect(y - scale * 0.46).toBeGreaterThan(-2)
    expect(y + scale * 0.17).toBeLessThan(floor + 2)
    expect(x - scale * 0.19).toBeGreaterThanOrEqual(-1)
    expect(x + scale * 0.36).toBeLessThanOrEqual(w)
    expect(held.x - held.r).toBeGreaterThanOrEqual(0)
    expect(held.x + held.r).toBeLessThanOrEqual(w + 1)
    expect(held.y - held.r).toBeGreaterThan(-2)
    expect(held.y + held.r).toBeLessThan(floor)
    // He is larger than the world, and it does not hide his head.
    expect(scale * 0.65).toBeGreaterThan(held.r * 2)
    expect(Math.max(held.x - held.r - (x + scale * 0.2), held.y - held.r - (y - scale * 0.1))).toBeGreaterThan(0)
  })
})

describe('the outbreak of the brambles', () => {
  const globe = { ground: new Uint8Array(GW * GH).fill(4) } as Globe
  // An ocean, where nothing sprouts.
  for (let lat = -60; lat < 60; lat += 0.14) for (let lon = -30; lon < 0; lon += 0.14) globe.ground[cellAt(lat, lon)] = 0
  const outbreak = outbreakOver(globe, 7)

  it('begins everywhere at once, and nowhere in particular', () => {
    const first = [...outbreak.sprouts].sort((a, b) => a.at - b.at).slice(0, 60)
    const corners = new Set(first.map(({ lat, lon }) => `${Math.floor((lon + 180) / 60)} ${lat > 0}`))
    expect(corners.size).toBeGreaterThanOrEqual(10)
    for (const { lat, lon } of outbreak.sprouts) expect(globe.ground[cellAt(lat, lon)]).toBeGreaterThan(0)
  })

  it('has all of the land in the end, and none of it before', () => {
    expect(outbreak.now).toBe(0)
    expect(Math.min(...outbreak.when.subarray(0, 4000), ...outbreak.when.subarray(50_000, 60_000))).toBeGreaterThanOrEqual(-0.03)
    expect(outbreak.when.every(when => when <= 1)).toBe(true)
    // It takes its time: halfway through, a good part of the world is still free.
    const gone = outbreak.when.filter(when => when < 0.5).length / outbreak.when.length
    expect(gone).toBeGreaterThan(0.15)
    expect(gone).toBeLessThan(0.85)
  })
})
