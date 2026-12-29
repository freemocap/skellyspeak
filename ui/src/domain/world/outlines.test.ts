import { describe, expect, it } from 'vitest'
import { decodeOutlines, encodeOutlines, isRiver, landIn, outlinesNear, shoreIn, sizeOfRiver, type Drawn } from './outlines'
import { drained } from './work'

const square = (west: number, south: number, size: number): [number, number][] => [[west, south], [west + size, south], [west + size, south + size], [west, south + size]]
const island: Drawn = { kind: 0, points: square(10, 10, 10) }
const lake: Drawn = { kind: 1, points: square(13, 13, 4) }
const islet: Drawn = { kind: 1, points: square(14, 14, 1) }
const river: Drawn = { kind: 6, points: [[12, 11], [15, 11.5], [20, 12]] }
const window = { west: 8, north: 22, across: 1, down: 1, width: 14, height: 14 }
const at = (land: Float32Array, lon: number, lat: number) => land[Math.floor(window.north - lat) * window.width + Math.floor(lon - window.west)]

describe('the outlines of the world', () => {
  it('can be read for one part of it, also where that lies across the edge of the map', () => {
    const drawn: Drawn[] = [{ kind: 0, points: square(0, 0, 4) }, { kind: 0, points: square(176, 0, 3) }, { kind: 0, points: square(-179, 0, 3) }, { kind: 3, points: [[1, 1], [2, 3]] }, { kind: 0, points: square(40, 40, 2) }], bytes = encodeOutlines(drawn), all = decodeOutlines(bytes)
    const near = (west: number, north: number) => drained(outlinesNear(bytes, { west, north, across: 0.5, down: 0.5, width: 12, height: 12 }))
    expect(near(-1, 5)).toEqual([all[0], all[3]])
    expect(near(177, 4)).toEqual([all[1], all[2]])
    expect(near(-183, 4)).toEqual([all[1], all[2]])
    expect(near(90, 4)).toEqual([])
  })
  it('come back as they were written, half a kilometer exact', () => {
    const wide: Drawn = { kind: 0, points: [[-180, -89.999], [179.9952, 83.1234], [-0.0049, 0.004]] }
    const [first, second, third] = decodeOutlines(encodeOutlines([island, river, wide]))
    expect([...first.lon]).toEqual([10, 20, 20, 10])
    expect([first.west, first.east, first.south, first.north]).toEqual([10, 20, 10, 20])
    expect([isRiver(first), isRiver(second), sizeOfRiver(second)]).toEqual([false, true, 5])
    wide.points.forEach(([lon, lat], nth) => { expect(third.lon[nth]).toBeCloseTo(lon, 2); expect(third.lat[nth]).toBeCloseTo(lat, 2) })
    expect(() => decodeOutlines(encodeOutlines([island]).slice(0, 6))).toThrow('end too early')
  })

  it('are land inside a coast, water in a lake, and land again on an island in it', () => {
    const land = landIn(decodeOutlines(encodeOutlines([island, lake, islet, river])), window)
    expect([at(land, 9.5, 15.5), at(land, 11.5, 15.5), at(land, 13.5, 13.5), at(land, 14.5, 14.5), at(land, 19.5, 19.5)]).toEqual([0, 1, 0, 1, 1])
    // Half a cell is half land.
    const [half] = landIn(decodeOutlines(encodeOutlines([{ kind: 0, points: square(0, 0, 1) }])), { west: 0.5, north: 1, across: 1, down: 1, width: 1, height: 1 })
    expect(half).toBeCloseTo(0.5, 5)
  })

  it('go on beyond the edge of the map', () => {
    const [far] = [decodeOutlines(encodeOutlines([{ kind: 0, points: square(176, 0, 4) }, { kind: 0, points: square(-180, 0, 4) }]))]
    const land = landIn(far, { west: 174, north: 4, across: 1, down: 1, width: 12, height: 4 })
    expect([...land.slice(0, 12)]).toEqual([0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0])
  })

  it('say how far the shore is, on both sides of it', () => {
    const land = landIn(decodeOutlines(encodeOutlines([island])), window)
    const shore = shoreIn(land, window.width, window.height, 9)
    const row = 7 * window.width
    expect([...shore.slice(row, row + 6)]).toEqual([-2, -1, 1, 2, 3, 4])
    expect(Math.max(...shore)).toBe(5)
    expect([...shoreIn(new Float32Array(9), 3, 3, 9)]).toEqual(Array(9).fill(-9))
  })
})
