import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GH, GW } from './globe-grid'
import { TONGUES, heardAt, reachOf } from './tongues'

interface ParityPoint {
  lat: number
  lon: number
  codes: string[]
}

const repoRoot = resolve(import.meta.dirname, '../../../..')

describe('tongues', () => {
  it('loads all bundled tongues and answers Central America locations', () => {
    expect(TONGUES.length).toBeGreaterThan(300)
    expect(heardAt(14.84, -89.14).map(t => t.code)).toEqual(['es'])
    const livingston = heardAt(15.83, -88.75).map(t => t.own)
    expect(livingston).toContain('Garifuna')
    expect(livingston).toContain('español')
    const atitlan = heardAt(14.64, -91.23)
    expect(atitlan.length).toBeLessThanOrEqual(4)
    expect(atitlan.map(t => t.code)).toContain('es')
  })

  it('matches the shared 200-point parity fixture read by Rust tests', () => {
    const raw = readFileSync(resolve(repoRoot, 'ui/tests/fixtures/tongues-parity.json'), 'utf8')
    const points = JSON.parse(raw) as ParityPoint[]
    expect(points).toHaveLength(200)
    for (const [idx, pt] of points.entries()) {
      const actual = heardAt(pt.lat, pt.lon).map(t => t.code)
      expect(actual.length, `point ${idx}`).toBeGreaterThanOrEqual(1)
      expect(actual.length, `point ${idx}`).toBeLessThanOrEqual(4)
      expect(actual, `point ${idx} (${pt.lat}, ${pt.lon})`).toEqual(pt.codes)
    }
  })

  it('lights up land cells for a spoken language code', () => {
    const ground = new Uint8Array(GW * GH).fill(1)
    const reach = reachOf('es', ground)
    const copanRow = Math.floor((90 - 14.84) / 180 * GH)
    const copanCol = Math.floor((-89.14 + 180) / 360 * GW)
    expect(reach[copanRow * GW + copanCol]).toBeGreaterThan(200)
  })
})
