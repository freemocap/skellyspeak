import { AROUND } from '../art/holding'
import { css } from '../art/canvas'
import { SCARLET } from '../art/holding-parts'
import { RAMPS } from '../art/palette'
import { BUST } from '../art/passers-by'
import { WAVES } from '../art/waving'
import type { Doll } from './stage-doll'
import { BODY } from './stage-layout'
import type { Pose } from './stage-pose'

/** Puts one person on the picture: what is behind them, head and shoulders, what they hold, and a raised arm. */

/** Their head moves by itself down to this row of their picture. */
const NECK = 46
const [INK, RED, SHINE] = [css(RAMPS.black[0]), css(SCARLET[3]), css(SCARLET[4])]

/** `left` and `top` are where their portrait begins, `frame` is the picture of what they hold, and `beat` that of the arm that waves. */
export function drawFigure(paper: CanvasRenderingContext2D, doll: Doll, { head, face, arm }: Pose, left: number, top: number, frame: number, beat: number): void {
  const behind = doll.behind(frame), before = doll.before(frame, arm !== null), art = doll.face(face), [x, y] = [Math.round(head.x), Math.round(head.y)]
  if (behind) paper.drawImage(behind, left - AROUND.left, top - AROUND.top)
  if (x === 0 && y === 0) paper.drawImage(art, left, top)
  else {
    paper.drawImage(art, 0, NECK - 2, BODY, BUST - NECK + 2, left, top + NECK - 2, BODY, BUST - NECK + 2)
    paper.drawImage(art, 0, 0, BODY, NECK, left + x, top - y, BODY, NECK)
  }
  if (before) paper.drawImage(before, left - AROUND.left, top - AROUND.top)
  if (!arm) return
  // An arm goes to and fro through all of its pictures.
  const nth = beat % (WAVES * 2 - 2), raised = arm === 'seeks' ? doll.seeks() : doll.arm(nth < WAVES ? nth : WAVES * 2 - 2 - nth)
  paper.drawImage(raised.art, left + raised.x + (arm === 'seeks' ? x : 0), top + raised.y - (arm === 'seeks' ? y : 0))
}

/** An edge of light around somebody. */
export function drawEdge(paper: CanvasRenderingContext2D, doll: Doll, left: number, top: number): void {
  const light = doll.light()
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1]]) paper.drawImage(light, left - AROUND.left + a, top - AROUND.top + b)
}

/** The cross is as wide as a face. Its two strokes come one after the other, `share` of both from 0 to 1. */
const CROSS = { left: 14, right: 48, top: 12, long: 36 }
export function drawCrossed(paper: CanvasRenderingContext2D, doll: Doll, left: number, top: number, share: number): void {
  paper.drawImage(doll.pale(), left - AROUND.left, top - AROUND.top)
  for (const [nth, from, way] of [[0, CROSS.left, 1], [1, CROSS.right, -1]] as const) {
    const long = Math.round(CROSS.long * Math.max(0, Math.min(1, share * 2 - nth)))
    const stroke = (tone: string, wide: number, begins: number, high: number) => {
      paper.fillStyle = tone
      for (let at = begins; at < long - begins; at += 1) paper.fillRect(left + from + way * at - (wide >> 1), top + CROSS.top + at - (high >> 1), wide, high)
    }
    stroke(INK, 9, 0, 3); stroke(RED, 7, 0, 1); stroke(SHINE, 3, 2, 1)
  }
}
