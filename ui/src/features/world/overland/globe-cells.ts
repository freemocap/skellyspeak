import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KM, RAD, ragAt, turned, type At } from '../../../domain/world/land'

/** The cells of the globe as its painter wants them: everything about one in a single number. What lies apart in memory is
 * fetched piece by piece, and that took longer than all of the painting.
 *
 * Its lowest four bits are the ground (0 is water, as in `Globe`). Then come eight for the relief, eight for how far away
 * land is, and twelve for how far inside of a cleared part it lies. */
export const RELIEF = 4
export const OFFSHORE = 12
export const INSIDE = 20

/** How far inside is counted in cells, from this on and in so many steps for each. */
export const LEAST = -8
export const FINE = 256
const MOST = (1 << 12) - 1
/** Into how many steps a cell is divided for how ragged its edge is. That is never more than 3.4 cells. */
const RAGGED = 36
const UNKNOWN = -128

export interface GlobeDisc extends At {
  r: number
  power: number
  flare: number
}

export class GlobeCells {
  readonly cells = new Uint32Array(GW * GH)
  /** Every second one of them, across and down. From far off a pixel has more than that under it, and four times as much
   * memory took longer to read than all the rest of the painting. */
  readonly half = new Uint32Array(GW * GH / 4)
  /** Which of the cleared parts each cell is nearest to. */
  readonly owner = new Uint8Array(GW * GH)
  /** How ragged the edge is in a cell, in steps, worked out when somebody first wants to know. */
  private readonly rag = new Int8Array(GW * GH).fill(UNKNOWN)
  private touched: number[] = []
  /** Bounding box [minX, minY, maxX, maxY] of cells modified by the most recent `lay()`, or null if none. */
  dirtyRect: readonly [number, number, number, number] | null = null

  get bytes(): number { return this.cells.byteLength + this.half.byteLength + this.owner.byteLength + this.rag.byteLength }

  constructor({ ground, relief, offshore }: Globe) {
    for (let n = 0; n < this.cells.length; n += 1) this.cells[n] = ground[n] | relief[n] << RELIEF | offshore[n] << OFFSHORE
    for (let y = 0; y < GH; y += 2) for (let x = 0; x < GW; x += 2) this.half[y / 2 * (GW / 2) + x / 2] = this.cells[y * GW + x]
  }
  /** The half of them is to know as well. */
  private pass(n: number): void {
    const x = n % GW, y = (n - x) / GW
    if ((x | y) % 2 === 0) this.half[y / 2 * (GW / 2) + x / 2] = this.cells[n]
  }

  /** Lays out what has been cleared of brambles, with an edge as ragged as brambles are. */
  lay(discs: readonly GlobeDisc[]): void {
    const { cells, rag, owner } = this, rest = (1 << INSIDE) - 1
    let minX = GW, maxX = -1, minY = GH, maxY = -1
    const mark = (n: number) => {
      const y = (n / GW) | 0, x = n - y * GW
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    for (const n of this.touched) { mark(n); cells[n] &= rest; this.pass(n) }
    this.touched = []
    discs.forEach((disc, index) => {
      if (disc.r <= 0) return
      const reach = disc.r + 7, up = reach * KM / DEG
      const from = Math.max(0, Math.floor((90 - disc.lat - up) / 180 * GH)), to = Math.min(GH - 1, Math.ceil((90 - disc.lat + up) / 180 * GH))
      for (let y = from; y <= to; y += 1) {
        const lat = 90 - (y + 0.5) / GH * 180, k = Math.cos(lat * RAD) * DEG / KM, dy = (lat - disc.lat) * DEG / KM
        const half = Math.min(GW / 2 - 1, Math.ceil(reach / Math.max(0.01, k) / 360 * GW)), middle = Math.floor((disc.lon + 180) / 360 * GW)
        for (let e = -half; e <= half; e += 1) {
          const x = ((middle + e) % GW + GW) % GW, n = y * GW + x
          const deep = disc.r - Math.hypot(turned((x + 0.5) / GW * 360 - 180 - disc.lon) * k, dy)
          if (deep < -7) continue
          // Farther in than can be counted here nobody asks whose land it is.
          const much = Math.min(MOST, Math.round((deep - LEAST) * FINE)), had = cells[n] >>> INSIDE
          if (much <= had) continue
          if (had === 0) this.touched.push(n)
          cells[n] = cells[n] & rest | much << INSIDE
          owner[n] = index
        }
      }
    })
    for (const n of this.touched) {
      mark(n)
      if (rag[n] === UNKNOWN) rag[n] = Math.round(ragAt(90 - (Math.floor(n / GW) + 0.5) / GH * 180, (n % GW + 0.5) / GW * 360 - 180) * RAGGED)
      cells[n] = cells[n] & rest | Math.max(0, Math.min(MOST, (cells[n] >>> INSIDE) + Math.round(rag[n] / RAGGED * FINE))) << INSIDE
      this.pass(n)
    }
    this.dirtyRect = maxX >= minX && maxY >= minY ? [minX, minY, maxX, maxY] : null
  }
}
