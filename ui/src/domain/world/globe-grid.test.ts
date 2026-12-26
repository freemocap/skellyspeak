import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSurveyOutputs, decodeRgbPng, loadWrittenPlaces } from '../../../tools/survey-globe'
import { GH, GW, bendOf, cellAt, packGlobe, surveyGlobe, unpackGlobe } from './globe-grid'
import { turned } from './land'
import { settle } from './settle'

const repoRoot = resolve(import.meta.dirname, '../../../..')
const bytesEqual = (a: Uint8Array | Int32Array, b: Uint8Array | Int32Array): boolean =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength))

describe('globe grid and survey', () => {
  const places = loadWrittenPlaces(repoRoot)
  const { globe, png, chancePlaces, chanceYaml } = buildSurveyOutputs(places, surveyGlobe, packGlobe, settle)

  it('places every written location on land', () => {
    expect(places).toHaveLength(118)
    expect(places.filter(p => globe.ground[cellAt(p.lat, p.lon)] === 0)).toEqual([])
  })

  it('grows rivers that all reach the sea without cycles', () => {
    const size = GW * GH
    const state = new Uint8Array(size) // 0 = unvisited, 1 = visiting, 2 = verified
    let riverCells = 0
    for (let i = 0; i < size; i += 1) {
      if (globe.river[i] === 0) continue
      riverCells += 1
      if (state[i] === 2) continue
      const path: number[] = []
      let cur = i
      while (cur >= 0 && cur < size && globe.ground[cur] !== 0) {
        if (state[cur] === 1) throw new Error(`river cycle at cell ${cur}`)
        if (state[cur] === 2) break
        state[cur] = 1
        path.push(cur)
        const next = globe.down[cur]
        if (next < 0 || next >= size) throw new Error(`river dead end or out of bounds at cell ${cur}: ${next}`)
        cur = next
      }
      if (cur >= 0 && cur < size && state[cur] !== 2 && globe.ground[cur] !== 0) {
        throw new Error(`river did not reach sea at cell ${cur}`)
      }
      for (const cell of path) state[cell] = 2
    }
    expect(riverCells).toBeGreaterThan(5000)
  })

  it('packs and unpacks without losing ground, rivers, flow directions, or offshore distances', () => {
    const packed = packGlobe(globe)
    expect(packed.length).toBe(GW * GH * 3)
    const back = unpackGlobe(packed)
    for (let i = 0; i < GW * GH; i += 1) {
      if (back.ground[i] !== globe.ground[i]) throw new Error(`ground mismatch at ${i}`)
      if (back.river[i] !== globe.river[i]) throw new Error(`river mismatch at ${i}`)
      if (globe.river[i] && back.down[i] !== globe.down[i]) throw new Error(`down mismatch at ${i}`)
      if (back.offshore[i] !== Math.min(60, globe.offshore[i])) throw new Error(`offshore mismatch at ${i}`)
    }
    expect(bytesEqual(packGlobe(back), packed)).toBe(true)

    const rgba = new Uint8ClampedArray(GW * GH * 4)
    for (let i = 0; i < GW * GH; i += 1) {
      rgba[i * 4] = packed[i * 3]
      rgba[i * 4 + 1] = packed[i * 3 + 1]
      rgba[i * 4 + 2] = packed[i * 3 + 2]
      rgba[i * 4 + 3] = 255
    }
    const fromRgba = unpackGlobe(rgba)
    expect(bytesEqual(fromRgba.ground, back.ground)).toBe(true)
    expect(bytesEqual(fromRgba.river, back.river)).toBe(true)
    expect(bytesEqual(fromRgba.down, back.down)).toBe(true)
    expect(bytesEqual(fromRgba.offshore, back.offshore)).toBe(true)
    expect(bytesEqual(fromRgba.relief, back.relief)).toBe(true)
  })

  it('matches the checked-in land.png and places-by-chance.yaml', () => {
    const checkedInPng = readFileSync(resolve(repoRoot, 'ui/public/world/land.png'))
    expect(checkedInPng.equals(png)).toBe(true)

    const decoded = decodeRgbPng(checkedInPng)
    expect([decoded.width, decoded.height]).toEqual([GW, GH])
    expect(bytesEqual(decoded.rgb, packGlobe(globe))).toBe(true)

    expect(chancePlaces).toHaveLength(4711)
    const checkedInChance = readFileSync(resolve(repoRoot, 'content/world/places-by-chance.yaml'), 'utf8')
    const expectedGridLines = chanceYaml.split('\n').filter(line => line.startsWith('  - { id: w'))
    const checkedInGridLines = checkedInChance.split('\n').filter(line => line.startsWith('  - { id: w'))
    expect(checkedInGridLines).toEqual(expectedGridLines)
    // Every appended gazetteer city/POI spot must also stand on dry land.
    const extraMatches = [...checkedInChance.matchAll(/^  - \{ id: ((?:city|poi)-\S+), lat: ([-\d.]+), lon: ([-\d.]+),/gm)]
    expect(extraMatches.length).toBeGreaterThan(2000)
    for (const [, id, lat, lon] of extraMatches) {
      expect(globe.ground[cellAt(Number(lat), Number(lon))], `${id} stands in water`).toBeGreaterThan(0)
    }
  })

  it('bends rivers within their grid cell', () => {
    const c = cellAt(14.84, -89.14)
    const b = bendOf(c)
    expect(b.lat).toBeGreaterThan(14)
    expect(b.lat).toBeLessThan(15.5)
    expect(turned(b.lon)).toBeGreaterThan(-90)
    expect(turned(b.lon)).toBeLessThan(-88.5)
  })
})
