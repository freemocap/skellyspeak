import { css } from '../art/canvas'
import { SCARLET } from '../art/holding-parts'
import { RAMPS, type Color } from '../art/palette'

/** What is small and flies about for a moment: hearts from one to the other who have found each other, sparks, confetti at the end of a
 * round, and the notes of a guitar. */

type Kind = 'heart' | 'spark' | 'paper' | 'note'
interface Speck { kind: Kind; x: number; y: number; dx: number; dy: number; falls: number; age: number; lasts: number; tone: Color; seed: number }
export interface Place { x: number; y: number }

/** `w` is where it shines. */
const SHAPES: Partial<Record<Kind, readonly string[]>> = {
  heart: ['.xx.xx.', 'xwxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
  note: ['..xxxxx', '..x...x', '..x...x', '.xx..xx', 'xxx.xxx', '.x...x.'],
}
const PAPERS = [SCARLET[3], RAMPS.gold[4], RAMPS.leaf[3], RAMPS.cobalt[3], RAMPS.pink[3], RAMPS.violet[3], RAMPS.white[5]]
const [EDGE, SHINE] = [css(RAMPS.black[0]), css(RAMPS.white[5])]
/** How fast a heart falls, and how many of everything there are at most. */
const [PULL, MOST] = [330, 220]

export interface Specks {
  /** So many hearts, from one place to the other, one after another. */
  hearts: (from: Place, to: Place, many: number) => void
  sparks: (at: Place, many: number) => void
  /** Bits of paper fall from above, over the whole width, for some seconds. */
  confetti: (width: number, height: number) => void
  note: (at: Place) => void
  step: (seconds: number) => void
  draw: (paper: CanvasRenderingContext2D) => void
}

export function createSpecks(still: boolean): Specks {
  let all: Speck[] = []
  const about = (much: number) => (Math.random() - 0.5) * 2 * much
  const add = (many: number, make: (nth: number) => Omit<Speck, 'seed'>) => {
    if (still) return
    for (let nth = 0; nth < many && all.length < MOST; nth += 1) all.push({ ...make(nth), seed: Math.floor(Math.random() * 997) })
  }

  return {
    hearts(from, to, many) {
      add(many, nth => {
        // In a bow, so that it gets there just when it is over.
        const lasts = 0.62 + Math.random() * 0.2, [x, y] = [from.x + about(8), from.y + about(6)], [dx, dy] = [(to.x + about(9) - x) / lasts, (to.y - y) / lasts - PULL * lasts / 2]
        return { kind: 'heart', x, y, dx, dy, falls: PULL, age: -nth * 0.065, lasts, tone: nth % 3 === 2 ? RAMPS.pink[3] : SCARLET[3] }
      })
    },
    sparks({ x, y }, many) {
      add(many, nth => {
        const turn = Math.random() * Math.PI * 2, fast = 34 + Math.random() * 74
        return { kind: 'spark', x, y, dx: Math.cos(turn) * fast, dy: Math.sin(turn) * fast - 22, falls: 70, age: -Math.random() * 0.12, lasts: 0.55 + Math.random() * 0.4, tone: RAMPS.gold[3 + nth % 3] }
      })
    },
    confetti(width, height) {
      const many = Math.min(190, Math.round(width / 2.2)), lasts = height / 58
      add(many, nth => ({ kind: 'paper', x: Math.random() * width, y: -6, dx: about(14), dy: 52 + Math.random() * 46, falls: 0, age: -Math.random() * 2.2, lasts, tone: PAPERS[nth % PAPERS.length] }))
    },
    note({ x, y }) { add(1, () => ({ kind: 'note', x, y, dx: 9 + about(5), dy: -19, falls: 0, age: 0, lasts: 1.25, tone: RAMPS.black[1] })) },
    step(dt) {
      for (const speck of all) {
        speck.age += dt
        if (speck.age < 0) continue
        // Paper sails from side to side, and so does a note.
        const sails = speck.kind === 'paper' ? Math.sin(speck.age * 3.2 + speck.seed) * 26 : speck.kind === 'note' ? Math.sin(speck.age * 7) * 16 : 0
        speck.dy += speck.falls * dt
        speck.x += (speck.dx + sails) * dt; speck.y += speck.dy * dt
      }
      all = all.filter(({ age, lasts }) => age < lasts)
    },
    draw(paper) { for (const speck of all) if (speck.age >= 0) drawn(paper, speck) },
  }
}

function drawn(paper: CanvasRenderingContext2D, { kind, x, y, age, lasts, tone, seed }: Speck): void {
  const [px, py, left] = [Math.round(x), Math.round(y), lasts - age], rows = SHAPES[kind]
  paper.fillStyle = css(tone)
  if (kind === 'paper') {
    // It turns over and over while it falls.
    const turn = Math.sin(age * 9 + seed), wide = Math.abs(turn) < 0.3 ? 1 : seed % 3 ? 3 : 4
    paper.globalAlpha = turn < 0 ? 0.72 : 1; paper.fillRect(px - (wide >> 1), py, wide, seed % 2 ? 4 : 3); paper.globalAlpha = 1
  } else if (rows) {
    // It flickers before it is gone.
    if (left < 0.14 && Math.floor(age * 40) % 2) return
    const [ax, ay] = [px - (rows[0].length >> 1), py - (rows.length >> 1)]
    paper.fillStyle = kind === 'note' ? SHINE : EDGE
    for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) write(paper, rows, ax + a, ay + b, 'xw')
    paper.fillStyle = css(tone); write(paper, rows, ax, ay, 'xw'); paper.fillStyle = SHINE; write(paper, rows, ax, ay, 'w')
  } else {
    paper.fillRect(px, py, 1, 1)
    if (left > 0.3 && seed % 3 === 0) { paper.fillRect(px - 1, py, 3, 1); paper.fillRect(px, py - 1, 1, 3) }
  }
}
/** Those pixels of a small shape that are one of `which`, in as few strokes as it takes. */
function write(paper: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number, which: string): void {
  rows.forEach((row, b) => {
    let from = -1
    for (let a = 0; a <= row.length; a += 1) {
      const on = a < row.length && which.includes(row[a])
      if (on && from < 0) from = a
      else if (!on && from >= 0) { paper.fillRect(left + from, top + b, a - from, 1); from = -1 }
    }
  })
}
