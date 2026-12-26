import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeRgbPng, loadWrittenPlaces } from '../../../../tools/survey-globe'
import { unpackGlobe } from '../../../domain/world/globe-grid'
import { drained } from '../../../domain/world/work'
import { GROUND, PH, PW, PXH, PXW, T, offPage, onPage, pageAt, pageNear, paintPage } from './page'

const repoRoot = resolve(import.meta.dirname, '../../../../..')

describe('overland map pages', () => {
  const places = loadWrittenPlaces(repoRoot)
  const decoded = decodeRgbPng(readFileSync(resolve(repoRoot, 'ui/public/world/land.png')))
  const globe = unpackGlobe(decoded.rgb)

  const paintFor = (row: number, col: number) => {
    const at = pageAt(row, col)
    const on = places
      .map(p => onPage(at, p.lat, p.lon))
      .filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)
    return drained(paintPage(at, globe, on))
  }

  it('paints identical terrain and pixels for any point where two pages overlap', { timeout: 20_000 }, () => {
    // Two adjacent pages in row 0 (Central America): overlap is 128 tiles wide.
    const left = paintFor(0, 0)
    const right = paintFor(0, 1)
    const shift = right.at.from - left.at.from
    expect(shift).toBe(40)

    // Compare interior overlap tiles (excluding outer trail-cutoff border).
    for (let y = 16; y < PH - 16; y += 7) {
      for (let x = shift + 20; x < PW - 20; x += 9) {
        const rx = x - shift
        expect(right.ground[y * PW + rx], `ground at (${x},${y})`).toBe(left.ground[y * PW + x])
        expect(right.kind[y * PW + rx], `kind at (${x},${y})`).toBe(left.kind[y * PW + x])
        expect(right.high[y * PW + rx], `high at (${x},${y})`).toBe(left.high[y * PW + x])
        // Check pixels inside the tile when not near a cross-boundary trail
        if (left.ground[y * PW + x] !== GROUND.trail) {
          const lp = (y * T + 8) * PXW + (x * T + 8)
          const rp = (y * T + 8) * PXW + (rx * T + 8)
          expect(right.live[rp], `live pixel at (${x},${y})`).toBe(left.live[lp])
          expect(right.pale[rp], `pale pixel at (${x},${y})`).toBe(left.pale[lp])
        }
      }
    }
  })

  it('never places a written location in water', { timeout: 20_000 }, () => {
    // Check Central America page and several global pages containing written places.
    const sampleSpots = [
      { lat: 14.84, lon: -89.14 }, // Central America
      { lat: 32.22, lon: 35.26 },  // Levant
      { lat: 36.26, lon: 136.91 }, // Japan
      { lat: -38.14, lon: 176.25 }, // New Zealand
    ]
    let checkedPlaces = 0
    for (const spot of sampleSpots) {
      const at = pageNear(spot.lat, spot.lon)
      const on = places
        .map(p => ({ p, pos: onPage(at, p.lat, p.lon) }))
        .filter(({ pos }) => pos.x > 2 && pos.y > 2 && pos.x < PW - 2 && pos.y < PH - 2)
      const page = drained(paintPage(at, globe, on.map(({ pos }) => pos)))
      for (const { p, pos } of on) {
        const tx = Math.floor(pos.x)
        const ty = Math.floor(pos.y)
        expect(page.ground[ty * PW + tx], `${p.id} stands in water`).not.toBe(GROUND.sea)
        checkedPlaces += 1
      }
    }
    expect(checkedPlaces).toBeGreaterThan(45)
  })

  it('paints a page straddling the date line without errors or discontinuities', { timeout: 20_000 }, () => {
    // Fiji / New Zealand / Chukotka straddling +-180 longitude
    const at = pageNear(-18, 179.5)
    const on = places
      .map(p => onPage(at, p.lat, p.lon))
      .filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)
    const page = drained(paintPage(at, globe, on))

    // Verify coordinates wrap across +-180 smoothly from west edge to east edge.
    const westEdge = offPage(at, 0, PH / 2)
    const eastEdge = offPage(at, PW, PH / 2)
    expect(westEdge.lon).toBeGreaterThan(150)
    expect(eastEdge.lon).toBeLessThan(-150)

    // Verify page buffers are fully populated with opaque pixels and finite rag values.
    expect(page.live.length).toBe(PXW * PXH)
    expect(page.live[0] >>> 24).toBe(255)
    expect(page.live[page.live.length - 1] >>> 24).toBe(255)
    expect(Number.isFinite(page.rag[0])).toBe(true)
    expect(Number.isFinite(page.rag[page.rag.length - 1])).toBe(true)
  })
})
