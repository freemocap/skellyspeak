import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bytesFromPng, decodeRgbPng } from '../../../../tools/earth/png'
import { unpackGlobe } from '../../../domain/world/globe-grid'
import { DEG, KM, LINE, RAD, kmTo, ragAt } from '../../../domain/world/land'
import { decodeOutlines } from '../../../domain/world/outlines'
import { ASKED, COUNTRY, MAP_TILE } from '../../../domain/world/outskirts'
import { drained } from '../../../domain/world/work'
import { RAMPS } from '../art/palette'
import { freeAround, landAround } from './around'
import { LPX, paintLeaf, type Leaf } from './leaf'
import { LAWN, LEAF, LT, onPage, pageNear, surveyPage } from './page'
import { footOn } from './portraits'

const COLUMNS = COUNTRY.width / ASKED + 1, ROWS = COUNTRY.height / ASKED + 1
const TOWN = { lat: 48.14, lon: 11.58 }
/** So many kilometers from a spot, to the right of it and up. */
const off = ({ lat, lon }: typeof TOWN, right: number, up: number) => ({ lat: lat + up / DEG, lon: lon + right / DEG / Math.cos(lat * RAD) })

it('says nothing where all of the land is free', () => {
  expect(freeAround(TOWN, [{ ...TOWN, reachKm: 180 }])).toBeNull()
  expect(freeAround(TOWN, [{ ...off(TOWN, 90, 0), reachKm: 180 }, { ...off(TOWN, -90, 0), reachKm: 180 }])).toBeNull()
})

it('has all of it closed where nothing holds the brambles back', () => {
  for (const places of [[], [{ ...TOWN, reachKm: 0 }], [{ ...off(TOWN, 900, 0), reachKm: 180 }]]) {
    const known = freeAround(TOWN, places)!
    expect(known).toHaveLength(COLUMNS * ROWS)
    expect(known.every(spot => spot < 0)).toBe(true)
  }
})

it('has the edge of free land where the map has it, ragged and all', () => {
  for (const [town, reachKm] of [[TOWN, 45], [{ lat: -34.6, lon: -58.38 }, 30], [{ lat: 0.3, lon: 179.95 }, 40]] as const) {
    const hold = off(town, 30, 12), known = freeAround(town, [{ ...hold, reachKm }])!
    let edge = 0
    known.forEach((spot, n) => {
      const at = off(town, ((n % COLUMNS) * ASKED - COUNTRY.width / 2) / MAP_TILE * KM, -(Math.floor(n / COLUMNS) * ASKED - COUNTRY.height / 2) / MAP_TILE * KM)
      const inside = ((reachKm - kmTo(at, hold)) / KM + ragAt(at.lat, at.lon) - LINE) * MAP_TILE
      if (Math.abs(inside) < 12) edge += 1
      // The map has every place in the middle of one of its tiles, so either end can be up to half a tile off.
      if (Math.abs(inside) > 22) expect(Math.sign(spot), `at ${n}`).toBe(Math.sign(inside))
    })
    expect(edge).toBeGreaterThan(2)
    expect(new Set(known.map(Math.sign)).size).toBeGreaterThan(1)
  }
})

describe('the land around a town, from as close by as the town', () => {
  const file = (name: string) => readFileSync(resolve(import.meta.dirname, '../../../../public/world', name))
  const globe = unpackGlobe(decodeRgbPng(file('land.png')).rgb), packed = bytesFromPng(file('outlines.png')), outlines = decodeOutlines(packed)
  /** One on a coast, one on a tiny island, one between two kinds of land, and one where two large rivers meet. */
  const TOWNS = { coast: { lat: 44.38, lon: -64.31 }, island: { lat: -4.62, lon: 55.46 }, border: { lat: 30.31, lon: -104.02 }, rivers: { lat: 15.5, lon: 32.55 } }
  const { water } = RAMPS, RIVER = new Set([water[2], water[3], water[4], water[5]])

  it.each(Object.entries(TOWNS))('is what the leaves of the map have there: %s', (which, town) => {
    const around = drained(landAround(town, { globe, outlines: packed })), on = pageNear(town.lat, town.lon), foot = footOn(on, town)
    const survey = drained(surveyPage(on, globe, outlines, [onPage(on, town.lat, town.lon)])), leaves = new Map<string, Leaf>()
    const pixelAt = (x: number, y: number) => {
      const [px, py] = [Math.floor(x * LT), Math.floor(y * LT)], [i, j] = [Math.floor(px / LPX), Math.floor(py / LPX)], key = `${i},${j}`
      const leaf = leaves.get(key) ?? drained(paintLeaf(survey, { x: i * LEAF, y: j * LEAF, discs: [{ x: foot.x, y: foot.y, r: 60, power: 0 }], places: [{ ...foot, wide: 1, tilled: false }] }))
      leaves.set(key, leaf)
      return { tone: leaf.pixels[(py - j * LPX) * LPX + px - i * LPX], wet: leaf.wet[Math.floor((py - j * LPX) / 16) * (LPX / 16) + Math.floor((px - i * LPX) / 16)] === 1 }
    }
    const count = { sea: 0, wet: 0, land: 0, dry: 0, lawn: 0, river: 0, flows: 0 }
    for (let y = 0; y < COUNTRY.height; y += 1) for (let x = 0; x < COUNTRY.width; x += 1) {
      const n = y * COUNTRY.width + x, { tone, wet } = pixelAt(foot.x + (x + 0.5 - COUNTRY.width / 2) / MAP_TILE, foot.y - 0.5 + (y + 0.5 - COUNTRY.height / 2) / MAP_TILE), lawn = LAWN[around.kinds[n]]
      if (around.shore[n] < -5) { count.sea += 1; count.wet += Number(wet) }
      else if (around.shore[n] > 5) {
        if (around.river[n] > 0.8) { count.river += 1; count.flows += Number(RIVER.has(tone)); continue }
        count.land += 1; count.dry += Number(!wet); count.lawn += Number([...lawn.broad, lawn.dark, lawn.stalk, lawn.tip].includes(tone))
      }
    }
    if (count.sea > 0) expect(count.wet / count.sea).toBeGreaterThan(0.98)
    expect(count.dry / count.land).toBeGreaterThan(0.98)
    // Trees, mountains and roads stand on some of it.
    expect(count.lawn / count.land).toBeGreaterThan(0.7)
    if (which === 'coast' || which === 'island') expect(count.sea).toBeGreaterThan(2000)
    else expect(count.sea).toBe(0)
    if (which === 'border') expect(new Set(around.kinds).size).toBeGreaterThan(1)
    if (which === 'rivers') { expect(count.river).toBeGreaterThan(150); expect(count.flows / count.river).toBeGreaterThan(0.85) }
  }, 30_000)
})
