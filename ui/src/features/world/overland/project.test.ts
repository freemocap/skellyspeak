import { describe, expect, it } from 'vitest'
import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { overlandLandHint } from './project'

const TEMPERATE = 4
/** An earth of nothing but land, or nothing but sea, and what else there is on it. */
const earth = (all: number, but: (ground: Uint8Array) => void = () => {}): Globe => {
  const ground = new Uint8Array(GW * GH).fill(all)
  but(ground)
  return { ground, relief: new Uint8Array(GW * GH), offshore: new Uint8Array(GW * GH), river: new Uint8Array(GW * GH) } as unknown as Globe
}

describe('what the land is like where a village stands', () => {
  it('tells a small island from a coast, and a coast from the middle of the land', () => {
    const at = { lat: 20, lon: 40 }, home = cellAt(at.lat, at.lon)
    const island = overlandLandHint(earth(0, ground => { ground[home] = TEMPERATE }), at.lat, at.lon)
    const coast = overlandLandHint(earth(TEMPERATE, ground => { for (let y = -3; y <= 3; y += 1) for (let x = 1; x <= 3; x += 1) ground[home + y * GW + x] = 0 }), at.lat, at.lon)
    const inland = overlandLandHint(earth(TEMPERATE), at.lat, at.lon)
    expect(island.seaAround).toBe(1)
    expect(coast.seaAround).toBeCloseTo(21 / 48)
    expect(inland.seaAround).toBe(0)
    expect([island, coast, inland].map(({ coastal }) => coastal)).toEqual([true, true, false])
    expect(coast.seaDx).toBeGreaterThan(0.99)
    expect(inland.seaDx).toBeNull()
  })
})
