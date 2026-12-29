import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { bytesFromPng, decodeRgbPng } from '../../../../tools/earth/png'
import { unpackGlobe } from '../../../domain/world/globe-grid'
import { decodeOutlines } from '../../../domain/world/outlines'
import { drained } from '../../../domain/world/work'
import { RAMPS, channels } from '../art/palette'
import { LPX, paintLeaf, type Leaf, type LeafAsk } from './leaf'
import { GROUND, LEAF, LT, PW, onPage, pageNear, paintSurvey, surveyPage } from './page'

// These paint real land, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const world = (name: string) => readFileSync(resolve(import.meta.dirname, '../../../../public/world', name))
const globe = unpackGlobe(decodeRgbPng(world('land.png')).rgb), outlines = decodeOutlines(bytesFromPng(world('outlines.png')))
/** Around the Gulf of Tehuantepec, with a coast, mountains, and two places with a trail between them. */
const [OAXACA, COAST] = [{ lat: 17.05, lon: -96.7 }, { lat: 16.2, lon: -95.2 }]
const at = pageNear(OAXACA.lat, OAXACA.lon), on = [OAXACA, COAST].map(({ lat, lon }) => onPage(at, lat, lon))
const survey = drained(surveyPage(at, globe, outlines, on))
const corner = ({ x, y }: { x: number; y: number }) => ({ x: Math.floor(x / LEAF) * LEAF, y: Math.floor(y / LEAF) * LEAF })
const paint = (ask: Partial<LeafAsk> & { x: number; y: number }): Leaf => drained(paintLeaf(survey, { discs: [], places: [], ...ask }))
const [town, coast] = on.map(corner)
/** Free land all around the first place. */
const FREE = { x: on[0].x, y: on[0].y, r: 60, power: 1 }

const brightness = ({ pixels }: Leaf) => pixels.reduce((sum, tone) => { const [red, green, blue] = channels(tone); return sum + red * 0.3 + green * 0.59 + blue * 0.11 }, 0) / pixels.length
const apart = (one: number, other: number) => { const [a, b] = [channels(one), channels(other)]; return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) }

describe('a leaf of the map', () => {
  it('has land and water where the page has them', () => {
    const page = drained(paintSurvey(survey))
    let [agree, all, wet] = [0, 0, 0]
    for (let row = -1; row <= 1; row += 1) for (let column = -1; column <= 1; column += 1) {
      const [x, y] = [coast.x + column * LEAF, coast.y + row * LEAF], leaf = paint({ x, y })
      for (let j = 0; j < LEAF; j += 1) for (let i = 0; i < LEAF; i += 1) {
        const sea = page.ground[(y + j) * PW + x + i] === GROUND.sea, cells = LT / 16
        // The middle of a tile, in the cells of the leaf.
        const here = leaf.wet[(j * cells + 2) * (LPX / 16) + i * cells + 2] === 1
        all += 1
        agree += Number(here === sea)
        wet += Number(sea)
      }
    }
    expect(wet / all).toBeGreaterThan(0.1)
    expect(wet / all).toBeLessThan(0.9)
    expect(agree / all).toBeGreaterThan(0.93)
  })

  it('goes on in the next one as if they were one picture', () => {
    for (const [x, y] of [[town.x, town.y], [coast.x, coast.y]]) {
      const discs = [{ ...FREE, r: 9 }], [left, right, below] = [paint({ x, y, discs }), paint({ x: x + LEAF, y, discs }), paint({ x, y: y + LEAF, discs })]
      const column = (leaf: Leaf, at: number) => Array.from({ length: LPX }, (_, row) => leaf.pixels[row * LPX + at]), row = (leaf: Leaf, at: number) => [...leaf.pixels.subarray(at * LPX, (at + 1) * LPX)]
      const between = (one: number[], other: number[]) => one.reduce((sum, tone, nth) => sum + apart(tone, other[nth]), 0) / LPX
      const inside = (step: (at: number) => number[]) => { const all = Array.from({ length: 40 }, (_, nth) => between(step(20 + nth * 10), step(21 + nth * 10))); return all.reduce((sum, one) => sum + one, 0) / all.length }
      // No more of a change from one leaf to the next than from one column or row to the next.
      expect(between(column(left, LPX - 1), column(right, 0))).toBeLessThan(inside(at => column(left, at)) * 1.8 + 4)
      expect(between(row(left, LPX - 1), row(below, 0))).toBeLessThan(inside(at => row(left, at)) * 1.8 + 4)
    }
  })

  it('is dusky where the brambles are, and bright where the land is free', () => {
    const [theirs, free] = [paint({ ...town }), paint({ ...town, discs: [FREE] })]
    expect(brightness(theirs)).toBeLessThan(brightness(free) * 0.8)
  })

  it('has fields around a place only once its people are out on their land again', () => {
    const tones = new Set([...RAMPS.gold.slice(3, 6)]), wheat = (tilled: boolean) => [-1, 0].flatMap(row => [-1, 0].map(column => paint({ x: town.x + column * LEAF, y: town.y + row * LEAF, discs: [FREE], places: [{ x: on[0].x, y: on[0].y, wide: 1.4, tilled }] }))).reduce((sum, { pixels }) => sum + pixels.reduce((n, tone) => n + Number(tones.has(tone)), 0), 0)
    expect(wheat(true)).toBeGreaterThan(wheat(false) + 300)
  })

  it('is without a hole, and the same every time', () => {
    const ask = { ...coast, discs: [{ ...FREE, r: 14 }] }, leaf = paint(ask)
    expect(leaf.pixels.every(tone => tone >>> 24 === 255)).toBe(true)
    expect(paint(ask)).toEqual(leaf)
  })
})
