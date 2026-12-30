import { bytesIn, css, letGo } from '../art/canvas'
import { shadeOf } from '../art/garden'
import { dewdrop } from '../art/icons'
import { RAMPS } from '../art/palette'
import { SHINING, type View } from '../art/skeleton'
import { Relief, type Frame, type Skin, type Spot, type Stuff } from '../art/solid'
import { GARDEN_STUFFS } from '../art/tools'
import { STANDS, type Gardener, type Strung } from './gardener'
import { lit, litStuffs, type Daylight } from './stage-light'
import type { Store } from './stage-store'

/** The picture of Skelly in his garden. He is by far the most work of all that is drawn there, so there is not a new one of him each time:
 * while nothing about him is quick, every other picture shows the last one again. Where a machine is slow, each picture of him is made
 * piece by piece while the garden goes on, so that he is never what everything else has to wait for. */

export interface Him {
  /** His time goes on. */
  step: (seconds: number) => void
  draw: (paper: CanvasRenderingContext2D) => void
  /** Something else than he has changed: how large he is, or what light he stands in. */
  again: () => void
  bytes: () => number
  clear: () => void
}

/** Whoever needs so long for one picture of him is slow, and is quick again below the other one, in milliseconds. */
const [SLOW, QUICK] = [3.2, 1.8]
/** So long is worked on him for one picture of the garden on a slow machine, in milliseconds, and while there is hardly anybody else to draw. */
const [SHARE, ALONE] = [1.5, 6]
/** Where he is slow and nothing about him is quick, so many pictures of the garden go by before he is drawn anew. */
const RESTS = 5
const STEP = 1 / 60
/** His star shines by itself, whatever light there is. */
const SHINES: ReadonlySet<number> = new Set([4])

/** A relief that can keep what is laid into it for later. */
class Patient extends Relief {
  /** What has not been laid yet, and how much of that is behind us. */
  private later: (() => void)[] = []
  private done = 0
  waits = false
  override clear(): void { super.clear(); this.later = []; this.done = 0 }
  override rod(a: Spot, b: Spot, thick: number, knob: number, stuff: number, part: number, light = 1): void {
    if (this.waits) this.later.push(() => super.rod(a, b, thick, knob, stuff, part, light))
    else super.rod(a, b, thick, knob, stuff, part, light)
  }
  override skin(skin: Skin, frame: Frame, size: number, part: number, paint: (a: number, b: number, c: number) => number): void {
    if (this.waits) this.later.push(() => super.skin(skin, frame, size, part, paint))
    else super.skin(skin, frame, size, part, paint)
  }
  override star(at: Spot, wide: number, high: number, over: number, stuff: number, part: number): void {
    if (this.waits) this.later.push(() => super.star(at, wide, high, over, stuff, part))
    else super.star(at, wide, high, over, stuff, part)
  }
  /** Goes on until this moment. It says whether everything is laid. */
  goOn(until: number): boolean {
    const { later } = this
    while (this.done < later.length) { later[this.done]!(); this.done += 1; if (performance.now() > until) break }
    return this.done === later.length
  }
}

export function createHim({ gardener, view, size, daylight, store, alone }: {
  gardener: Gardener
  view: () => View
  size: () => { width: number; height: number }
  daylight: Daylight
  store: Store
  /** Whether everything is about him for now. */
  alone: () => boolean
}): Him {
  let relief: Patient | null = null, sheet: { canvas: HTMLCanvasElement; paint: CanvasRenderingContext2D; image: ImageData; data: Uint32Array } | null = null
  /** What time he has not been told of yet, whether a picture is being made and all of it laid already, and whether there should be a new one. */
  let [owed, making, laid, due] = [0, false, false, true]
  let rested = 0
  /** How long one picture of him takes, and how long this one has taken so far. */
  let [takes, taken, slow] = [0, 0, false]
  let trunk = 0, next: Strung | null = null, shown: Strung | null = null
  let named = '', stuffs: readonly (Stuff | null)[] = GARDEN_STUFFS, shining = SHINING, bands = { light: '', dark: '' }

  function lights(): void {
    if (named === daylight.name) return
    named = daylight.name
    stuffs = litStuffs(GARDEN_STUFFS, daylight.folk, SHINES); shining = lit(SHINING, daylight.folk)
    bands = { light: css(lit(RAMPS.clay[5], daylight.folk)), dark: css(lit(RAMPS.clay[2], daylight.folk)) }
  }
  function lay(): void {
    if (!relief || !sheet) {
      const { x, scale } = view(), { width, height } = size(), art = document.createElement('canvas')
      art.width = Math.min(width, Math.round(x + scale)); art.height = height
      const paint = art.getContext('2d')!, image = new ImageData(new Uint8ClampedArray(art.width * art.height * 4), art.width, art.height)
      relief = new Patient(art.width, art.height); sheet = { canvas: art, paint, image, data: new Uint32Array(image.data.buffer) }
    }
    relief.waits = slow && shown !== null
    relief.clear()
    trunk = gardener.lay(relief, view()); next = gardener.strung(view())
    making = true; laid = false
  }
  function finish(): void {
    lights()
    relief!.ink(sheet!.data, stuffs, shining, { bold: 3, trunk })
    sheet!.paint.putImageData(sheet!.image, 0, 0)
    shown = next; making = false; rested = 0
  }
  function timed(work: () => void): void {
    const from = performance.now()
    work()
    taken += performance.now() - from
    if (making) return
    takes += (taken - takes) * (takes === 0 ? 1 : 0.2); taken = 0
    slow = slow ? takes > QUICK : takes > SLOW
  }

  return {
    step(seconds) {
      owed += seconds; rested += 1
      if (making || (!due && gardener.calm && rested <= (slow ? RESTS : 1))) return
      // His joints hang from one another, and only bear small steps, each as long as the last one.
      for (; owed > STEP * 0.98; owed -= STEP) { gardener.step(STEP); due = true }
    },
    draw(paper) {
      // Its last piece, in which it gets its colors, has a picture of the garden for itself.
      if (making) timed(() => { if (laid) finish(); else laid = relief!.goOn(performance.now() + (alone() ? ALONE : SHARE)) })
      else if (due) { due = false; timed(() => { lay(); if (!relief!.waits) finish() }) }
      if (!sheet || !shown) return
      const { x, y, scale } = view(), wide = Math.round(scale * 0.52), { art: shade } = store.get(`shade him ${wide}`, () => ({ art: shadeOf(wide, 9) }))
      paper.drawImage(shade, Math.round(x - wide * 0.47), Math.round(y + STANDS * scale) - 5)
      paper.drawImage(sheet.canvas, 0, 0)
      shown(paper, bands, store.get('dew 0', () => ({ art: dewdrop(0) })).art)
    },
    again() { letGo(sheet?.canvas); sheet = null; relief = null; making = false; due = true; shown = null },
    bytes: () => bytesIn(sheet?.canvas) + (relief ? relief.width * relief.height * 14 : 0),
    clear() { letGo(sheet?.canvas); sheet = null; relief = null; making = false },
  }
}
