import { dish } from '../art/dishes'
import { toCanvas } from '../art/canvas'
import { RAMPS } from '../art/palette'
import { disc, rect, sprite, type Sprite } from '../art/pixels'
import { STUFFS, SHINING, drawBody, seen, type View } from '../art/skeleton'
import { Relief, plus, times, type Spot } from '../art/solid'
import { LOOSE, OPEN, createMover, type Hold, type Stance } from '../beginning/acting'

/** The great Skelly as a waiter, with the joints that he has in the opening, and a tray on his open hand. */

export type Doing = 'waits' | 'listens' | 'gives' | 'glad' | 'sorry'

/** The hand with the tray, beside his shoulder, and stretched out to somebody. */
const CARRIES: Hold = { at: [0.35, -0.03, 0.13], point: [1, 0.06, 0.3], palm: [-0.08, 1, 0.12], curl: OPEN }
const GIVES: Hold = { ...CARRIES, at: [0.5, -0.02, 0.2] }
/** The other one, hanging from his long arm. */
const HANGS: Hold = { at: [-0.13, -0.34, 0.17], point: [0.12, -1, 0.12], palm: [1, 0, 0.25], curl: LOOSE }
/** And behind the place where he would have an ear. */
const CUPS: Hold = { at: [-0.075, 0.2, 0.18], point: [0.1, 1, -0.05], palm: [0.9, 0.1, 0.5], curl: [0.35, 0.16, 0.14, 0.16, 0.24] }

function stanceFor(doing: Doing, t: number, dips: number): Stance {
  const chest = { turn: 36, bend: 1, lean: 0, at: [0, 0, 0] as Spot }
  const tray = (hold: Hold): Hold => ({ ...hold, at: plus(hold.at, [0, -dips * 0.03, 0]) })
  switch (doing) {
    case 'waits': return { chest, head: { turn: 42, bend: 5, lean: 3 }, right: HANGS, left: tray(CARRIES), glad: 0.35 }
    // All ear, for somebody who has none.
    case 'listens': return { chest: { ...chest, turn: 40, bend: 5, lean: 4, at: [0.012, -0.004, 0] }, head: { turn: 50, bend: 7, lean: 11 }, right: CUPS, left: tray(CARRIES), glad: 0.3 }
    case 'gives': return { chest: { ...chest, turn: 44, bend: 7, lean: 6, at: [0.03, -0.01, 0] }, head: { turn: 49, bend: 9, lean: 6 }, right: HANGS, left: tray(GIVES), glad: 0.6 }
    case 'glad': return { chest: { ...chest, lean: -3 }, head: { turn: 44, bend: -6, lean: -5 }, right: HANGS, left: tray({ ...CARRIES, at: [0.34, 0.05, 0.13] }), glad: 1 }
    // He looks from the tray to them and back.
    case 'sorry': return { chest: { ...chest, bend: 4, lean: -3 }, head: { turn: t % 1.2 < 0.5 ? 34 : 48, bend: 13, lean: -7 }, right: HANGS, left: tray(CARRIES), glad: 0 }
  }
}

const TRAY = { width: 52, height: 9 }
/** A round tray of silver, seen from a little above. */
function tray(): Sprite {
  const art = sprite(TRAY.width, TRAY.height), { black, silver } = RAMPS, [cx, cy] = [TRAY.width / 2, 3.6]
  disc(art, cx, cy + 1.6, TRAY.width / 2, 3.9, black[0])
  disc(art, cx, cy + 0.9, TRAY.width / 2 - 1, 3.6, silver[2])
  disc(art, cx, cy, TRAY.width / 2 - 1, 3.4, silver[5])
  disc(art, cx, cy + 0.2, TRAY.width / 2 - 4, 2.4, silver[4])
  rect(art, 12, 3, 9, 1, silver[5]); rect(art, 15, 4, 12, 1, silver[5])
  return art
}

/** Where so many things stand on it, from its middle: those behind first, and none of them hides another. */
export function placesOn(many: number): { x: number; y: number }[] {
  const front = Math.min(many, many > 4 ? Math.ceil(many / 2) : many), behind = many - front
  const row = (count: number, y: number, shift: number) => Array.from({ length: count }, (_, nth) => ({ x: Math.round((nth - (count - 1) / 2) * Math.min(13, 46 / count)) + shift, y }))
  return [...row(behind, -3, 3), ...row(front, 1, 0)]
}

export interface Waiter {
  does: (doing: Doing) => void
  speak: (on: boolean) => void
  /** What is on his tray now. */
  carry: (goods: readonly string[]) => void
  step: (seconds: number) => void
  freeze: () => void
  draw: (paper: CanvasRenderingContext2D, width: number, height: number, view: View) => void
  /** The middle of his tray in the last picture. */
  tray: () => { x: number; y: number }
}

export function createWaiter(): Waiter {
  let [doing, since, clock]: [Doing, number, number] = ['waits', 0, 0]
  /** How far the tray gives way under something new, and how fast that changes. */
  let [dips, sinking] = [0, 0]
  let goods: readonly string[] = []
  /** When each of them was put down. */
  let put: number[] = []
  const mover = createMover(() => stanceFor(doing, since, dips))
  let relief: Relief | null = null
  let sheet: { canvas: HTMLCanvasElement; paint: CanvasRenderingContext2D; image: ImageData; data: Uint32Array } | null = null
  const silver = tray()
  let middle = { x: 0, y: 0 }
  /** The palm that the tray lies on. */
  const palm = (): Spot => { const { wrist, fingers } = mover.body.left; return plus(times(plus(wrist, fingers[2][0]), 0.5), [0.02, 0.03, 0]) }
  return {
    does(next) { if (next !== doing) { doing = next; since = 0 } if (next === 'sorry' || next === 'glad') mover.start() },
    speak: mover.speak,
    carry(next) {
      if (next.length > goods.length) sinking += 9
      put = next.map((good, nth) => goods[nth] === good ? put[nth] : clock)
      goods = next
    },
    step(dt) {
      since += dt; clock += dt
      sinking += (-dips * 260 - sinking * 13) * dt
      dips += sinking * dt
      mover.step(dt)
    },
    freeze() { dips = sinking = 0; put = put.map(() => -9); mover.freeze() },
    tray: () => middle,
    draw(paper, width, height, view) {
      if (!relief || !sheet || relief.width !== width || relief.height !== height) {
        const canvas = document.createElement('canvas')
        canvas.width = width; canvas.height = height
        const paint = canvas.getContext('2d')!, image = new ImageData(width, height)
        relief = new Relief(width, height)
        sheet = { canvas, paint, image, data: new Uint32Array(image.data.buffer) }
      }
      relief.clear()
      const trunk = drawBody(relief, mover.body, view, mover.face)
      relief.ink(sheet.data, STUFFS, SHINING, { bold: 3, trunk })
      sheet.paint.putImageData(sheet.image, 0, 0)
      paper.drawImage(sheet.canvas, 0, 0)
      const [x, y] = seen(view, palm())
      middle = { x: Math.round(x), y: Math.round(y) }
      paper.drawImage(toCanvas(silver), middle.x - (TRAY.width >> 1), middle.y - 4)
      placesOn(goods.length).forEach((at, nth) => {
        const art = dish(goods[nth])
        if (!art) return
        // It comes down from above, and stands a moment later.
        const fall = Math.max(0, 1 - (clock - put[nth]) / 0.16)
        paper.drawImage(toCanvas(art), middle.x + at.x - (art.width >> 1), middle.y + at.y - art.height + 2 - Math.round(fall * fall * 22))
      })
    },
  }
}
