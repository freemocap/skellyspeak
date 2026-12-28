import { describe, expect, it } from 'vitest'
import { GROUND, PH, PW, offPage, onPage, pageAt, type Page } from './page'
import { trailOver } from './trail'

const at = pageAt(0, 0)
/** A page of open land, with something else where `other` says so. */
const page = (other: (x: number, y: number) => number | null = () => null): Page => ({
  at, ground: Uint8Array.from({ length: PW * PH }, (_, n) => other(n % PW, Math.floor(n / PW)) ?? GROUND.land),
  kind: new Uint8Array(), high: new Uint8Array(), rag: new Float32Array(), tones: new Uint16Array(), live: new Uint32Array(), pale: new Uint32Array(),
})
const spots = (way: ReturnType<typeof trailOver>) => way!.map(({ lat, lon }) => onPage(at, lat, lon))

describe('the way over a page of the map', () => {
  it('begins and ends exactly where he is and where he was sent, and has no corners', () => {
    const [from, to] = [offPage(at, 40.2, 60.9), offPage(at, 60.7, 48.3)], way = trailOver(page(), from, to)!
    expect(way[0]).toEqual(from)
    expect(way[way.length - 1]).toEqual(to)
    const on = spots(way)
    for (let nth = 2; nth < on.length; nth += 1) {
      const turn = Math.atan2(on[nth].y - on[nth - 1].y, on[nth].x - on[nth - 1].x) - Math.atan2(on[nth - 1].y - on[nth - 2].y, on[nth - 1].x - on[nth - 2].x)
      expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(0.7)
    }
  })

  it('likes a trail, and goes around a small lake but over a large one', () => {
    // Of all ways that are equally long he takes the one with the trail.
    for (const row of [60, 66]) {
      const trail = spots(trailOver(page((_, y) => y === row ? GROUND.trail : null), offPage(at, 40.5, 60.5), offPage(at, 70.5, 66.5)))
      expect(trail.filter(({ y }) => Math.floor(y) === row).length).toBeGreaterThan(20)
    }
    const [from, to] = [offPage(at, 40.5, 60.5), offPage(at, 70.5, 60.5)]
    const wet = (x0: number, x1: number, y0: number, y1: number) => { const lake = (x: number, y: number) => x >= x0 && x < x1 && y >= y0 && y < y1; return spots(trailOver(page((x, y) => lake(x, y) ? GROUND.sea : null), from, to)).filter(({ x, y }) => lake(Math.floor(x), Math.floor(y))).length }
    // At most he cuts a corner of it.
    expect(wet(50, 58, 59, 62)).toBeLessThan(3)
    expect(wet(50, 58, 30, 90)).toBeGreaterThan(6)
  })

  it('is none where somebody is not on the page', () => {
    expect(trailOver(page(), offPage(at, 40, 60), offPage(at, PW + 3, 60))).toBeNull()
    expect(trailOver(page(), offPage(at, -3, 60), offPage(at, 40, 60))).toBeNull()
  })

  it('is no longer than a step where he is already', () => {
    const spot = offPage(at, 40.4, 60.4)
    expect(trailOver(page(), spot, offPage(at, 40.6, 60.8))).toHaveLength(2)
  })
})
