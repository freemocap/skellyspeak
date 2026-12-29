import { hash2 } from '../../../domain/world/noise'
import { bytesIn, css, letGo, sheetOf } from '../art/canvas'
import { RAMPS } from '../art/palette'
import { LPX, type Leaf, type LeafAsk } from './leaf'
import { soft } from './motion'
import { LEAF, LT, PH, PW, type PageAt } from './page'

/** The leaves of the map that are there, and the ones that are on their way. Whoever comes closer finds them painted
 * already: they are asked for around where somebody is heading, the nearest first, long before they are needed. */

interface Kept {
  canvas: HTMLCanvasElement
  wet: Uint8Array
  /** What the land around it was like when it was painted. */
  sign: string
  /** For which state of the world that was looked at last. */
  known: number
  used: number
  /** How much of it there is, from 0 to 1, over what was there before. */
  shown: number
  before: HTMLCanvasElement | null
}

/** So long one takes to come, in seconds. */
const COMES = 0.4
/** So many are asked for at once. Whoever turns around does not wait for all that they wanted before. */
const AT_ONCE = 2
/** So many are kept at least, of a megabyte each, and so many more than there are to be seen. */
const [KEPT, MORE] = [16, 6]
/** The cells in which there is open water, or not, and how many of them a leaf is across. */
const CELL = 16
const CELLS = LPX / CELL
const CREST = css(RAMPS.water[5])

/** Which leaf it is, for every page of its band. */
const keyOf = (at: PageAt, x: number, y: number) => `${at.row}:${at.from + x}:${y}`

export type KeptLeaves = Map<string, Kept>
export const bytesOf = (leaves: KeptLeaves): number => [...leaves.values()].reduce((sum, { canvas, before, wet }) => sum + bytesIn(canvas, before) + wet.byteLength, 0)
export const dropLeaves = (leaves: KeptLeaves): void => { for (const { canvas, before } of leaves.values()) letGo(canvas, before); leaves.clear() }

export class Leaves {
  private readonly asked = new Set<string>()
  private world = 0
  private clock = 0
  private gone = false
  /** Some of them are still on their way. */
  moving = false

  /** `about` says what there is around a leaf, and with `sign` whether that has changed. `kept` are the ones from before. */
  constructor(private readonly paint: (at: PageAt, ask: LeafAsk) => Promise<Leaf | null>, private readonly about: (at: PageAt, x: number, y: number) => LeafAsk & { sign: string }, private readonly arrived: () => void, private readonly kept: KeptLeaves = new Map()) {
    for (const one of kept.values()) { one.known = -1; one.used = 0; one.shown = 1; letGo(one.before); one.before = null }
  }

  get bytes(): number { return bytesOf(this.kept) }

  /** The world is another one than before: whatever it changes is painted anew. */
  again(): void { this.world += 1 }
  /** The land itself is: all of it is. */
  anew(): void { this.again(); for (const one of this.kept.values()) one.sign = '' }

  /** Asks for whatever is missing `across` and `down` tiles around a spot of a page. */
  want(at: PageAt, middle: { x: number; y: number }, across: number, down: number): void {
    if (this.asked.size >= AT_ONCE || this.gone) return
    const wanted: { x: number; y: number; key: string; far: number }[] = []
    let seen = 0
    for (let y = Math.floor((middle.y - down) / LEAF) * LEAF; y < middle.y + down; y += LEAF) for (let x = Math.floor((middle.x - across) / LEAF) * LEAF; x < middle.x + across; x += LEAF) {
      if (x < 0 || y < 0 || x >= PW || y >= PH) continue
      seen += 1
      const key = keyOf(at, x, y), has = this.kept.get(key)
      if (has) has.used = this.clock
      if (this.asked.has(key) || has?.known === this.world) continue
      wanted.push({ x, y, key, far: Math.hypot(x + LEAF / 2 - middle.x, y + LEAF / 2 - middle.y) })
    }
    for (const { x, y, key } of wanted.sort((a, b) => a.far - b.far)) {
      if (this.asked.size >= AT_ONCE) return
      const { sign, ...ask } = this.about(at, x, y), has = this.kept.get(key), world = this.world
      if (has?.sign === sign) { has.known = world; continue }
      this.asked.add(key)
      void this.paint(at, ask).then(leaf => {
        this.asked.delete(key)
        if (!leaf || this.gone) return
        const had = this.kept.get(key)
        letGo(had?.before)
        this.kept.set(key, { canvas: sheetOf({ width: LPX, height: LPX, data: leaf.pixels }), wet: leaf.wet, sign, known: world, used: this.clock, shown: 0, before: had?.canvas ?? null })
        this.trim(Math.max(KEPT, seen + MORE))
        this.arrived()
      })
    }
  }

  /** Whether all of a part of a page is there, in tiles. */
  covers(at: PageAt, left: number, top: number, right: number, bottom: number): boolean {
    for (let y = Math.floor(top / LEAF) * LEAF; y < bottom; y += LEAF) for (let x = Math.floor(left / LEAF) * LEAF; x < right; x += LEAF) {
      const one = this.kept.get(keyOf(at, x, y))
      if (!one || (one.shown < 1 && !one.before)) return false
    }
    return true
  }

  tick(dt: number, atOnce: boolean): void {
    this.clock += dt
    this.moving = false
    for (const one of this.kept.values()) {
      if (one.shown === 1) continue
      one.shown = atOnce ? 1 : Math.min(1, one.shown + dt / COMES)
      if (one.shown === 1) { letGo(one.before); one.before = null } else this.moving = true
    }
  }

  /** Lays a part of a page on `paper`, in the pixels of the leaves. `clock` is null for whoever wants nothing to move. */
  draw(paper: CanvasRenderingContext2D, at: PageAt, cx: number, cy: number, vw: number, vh: number, clock: number | null): void {
    paper.clearRect(0, 0, vw, vh)
    for (let y = Math.max(0, Math.floor(cy / LPX)); y * LPX < cy + vh && y * LEAF < PH; y += 1) for (let x = Math.max(0, Math.floor(cx / LPX)); x * LPX < cx + vw && x * LEAF < PW; x += 1) {
      const one = this.kept.get(keyOf(at, x * LEAF, y * LEAF))
      if (!one) continue
      const [left, top] = [x * LPX - cx, y * LPX - cy]
      if (one.before) paper.drawImage(one.before, left, top)
      paper.globalAlpha = soft(one.shown)
      paper.drawImage(one.canvas, left, top)
      if (clock !== null) this.crests(paper, one, (at.from + x * LEAF) * LT / CELL, (y * LEAF + at.row * 1000) * LT / CELL, left, top, vw, vh, clock)
      paper.globalAlpha = 1
    }
  }
  /** Small waves come and go on open water. */
  private crests(paper: CanvasRenderingContext2D, { wet }: Kept, X: number, Y: number, left: number, top: number, vw: number, vh: number, clock: number): void {
    paper.fillStyle = CREST
    for (let j = Math.max(0, Math.floor(-top / CELL)); j < CELLS && top + j * CELL < vh; j += 1) for (let i = Math.max(0, Math.floor(-left / CELL)); i < CELLS && left + i * CELL < vw; i += 1) {
      if (!wet[j * CELLS + i] || hash2(X + i, Y + j, 201) < 0.93) continue
      const turn = clock * 0.35 + hash2(X + i, Y + j, 202) * 7, u = turn % 1, long = Math.round(Math.sin(u * Math.PI) * 9)
      if (long > 1) paper.fillRect(left + i * CELL + 8 - (long >> 1) + Math.round(u * 6), top + j * CELL + 8, long, 1)
    }
  }

  private trim(most: number): void {
    const spare = [...this.kept].sort((a, b) => a[1].used - b[1].used).slice(0, Math.max(0, this.kept.size - most))
    for (const [key, { canvas, before }] of spare) { letGo(canvas, before); this.kept.delete(key) }
  }
  /** Lets go of all but so many. */
  keep(most: number): void { this.trim(most) }
  /** Hands over that many to whoever draws the map next. */
  give(most: number): KeptLeaves { this.trim(most); this.gone = true; return new Map(this.kept) }
}
