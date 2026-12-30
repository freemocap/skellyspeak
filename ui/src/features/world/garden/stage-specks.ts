import { css, toCanvas } from '../art/canvas'
import { BUILDS, INKS, type BeetleKind } from '../art/beetles'
import { crownOf } from '../art/king'
import { LETTERS } from '../art/letters'
import { RAMPS, type Color } from '../art/palette'

/** Whatever is small and flies about for a moment: drops, crumbs, dust, and letters that have come off. Nothing of it means anything. */

export type Kind = 'drop' | 'crumb' | 'dust' | 'spark' | 'letter' | 'bubble' | 'crown' | 'case' | 'poof' | 'petal'
interface Speck {
  kind: Kind
  x: number
  y: number
  dx: number
  dy: number
  age: number
  floor: number
  size: number
  tone: Color
  rows: readonly string[] | null
  /** Whose wing case it is, and how fast it turns. */
  of: { kind: BeetleKind; seed: number } | null
  spins: number
  turn: number
}
/** How fast each kind falls, how much the air holds it back, how long it is there, and how much of its speed is left when it hits the ground. */
const KINDS: Record<Kind, { fall: number; holds: number; last: number; hops: number }> = {
  drop: { fall: 300, holds: 0.4, last: 0.55, hops: 0 }, crumb: { fall: 210, holds: 1.5, last: 0.9, hops: 0.25 },
  dust: { fall: -6, holds: 3.2, last: 0.6, hops: 0 }, spark: { fall: 14, holds: 2.4, last: 0.8, hops: 0 },
  letter: { fall: 260, holds: 0.7, last: 1.5, hops: 0.42 }, bubble: { fall: -12, holds: 1.1, last: 1.6, hops: 0 },
  crown: { fall: 260, holds: 0.2, last: 600, hops: 0.46 },
  case: { fall: 420, holds: 0.3, last: 1.5, hops: 0.4 }, poof: { fall: -10, holds: 4.5, last: 0.42, hops: 0 },
  petal: { fall: 46, holds: 1.5, last: 2.6, hops: 0 },
}
const DEW = [RAMPS.dew[5], RAMPS.dew[4], RAMPS.dew[3], RAMPS.dew[2]] as const
const MOST = 260
const lettered = (nth: number) => LETTERS[Math.abs(nth) % LETTERS.length].small

export interface Specks {
  one: (speck: Partial<Speck> & { kind: Kind; x: number; y: number }) => void
  /** `floor` is where they hit the ground, and `much` goes from 0 to 1. */
  splash: (x: number, y: number, floor: number, much: number) => void
  /** `far` is how much farther than usual they fly. */
  letters: (x: number, y: number, floor: number, many: number, seed: number, far?: number) => void
  crumbs: (x: number, y: number, floor: number, many: number, tones: readonly Color[]) => void
  puff: (x: number, y: number, many: number, tones: readonly Color[], far: number) => void
  sparks: (x: number, y: number, many: number, far: number) => void
  /** Somebody is gone in a cloud of dust, so wide. */
  poof: (x: number, y: number, wide: number, tones: readonly Color[]) => void
  step: (seconds: number) => void
  draw: (paper: CanvasRenderingContext2D) => void
  clear: () => void
}

/** `cases` has the pictures of the wing cases that fly off: whose, turned by so many eighths of half a turn, and so much of it gone. */
export function createSpecks(
  still: boolean,
  cases: (kind: BeetleKind, seed: number, step: number, gone: number) => { art: HTMLCanvasElement; x: number; y: number }
): Specks {
  let all: Speck[] = []
  const add: Specks['one'] = speck => {
    if (!still && all.length < MOST) {
      all.push({ dx: 0, dy: 0, age: 0, floor: Infinity, size: 1, tone: DEW[0], rows: null, of: null, spins: 0, turn: 0, ...speck })
    }
  }
  const about = (far: number) => (Math.random() - 0.5) * 2 * far
  const times = (many: number, make: (nth: number) => void) => { for (let nth = 0; nth < many; nth += 1) make(nth) }

  function write(paper: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number): void {
    rows.forEach((row, b) => {
      let from = -1
      for (let a = 0; a <= row.length; a += 1) {
        const on = row[a] === '#'
        if (on && from < 0) from = a
        else if (!on && from >= 0) { paper.fillRect(left + from, top + b, a - from, 1); from = -1 }
      }
    })
  }

  return {
    one: add,
    splash(x, y, floor, much) {
      times(6 + much * 14, nth => {
        const turn = Math.random() * Math.PI * 2, far = (26 + Math.random() * 74) * (0.5 + much * 0.6)
        add({ kind: 'drop', x, y, dx: Math.cos(turn) * far, dy: Math.sin(turn) * far * 0.8 - 46, floor, tone: DEW[nth % DEW.length], size: nth % 3 ? 1 : 2 })
      })
    },
    letters(x, y, floor, many, seed, far = 1) {
      times(many, nth => add({
        kind: 'letter', x: x + about(7 * far), y: y + about(5 * far), dx: about(64 * far), dy: (-66 - Math.random() * 80) * far ** 0.6,
        floor: floor + Math.random() * 5, tone: INKS[(seed + nth) % INKS.length], rows: lettered(seed * 7 + nth * 11),
        age: -Math.random() * 0.05,
      }))
    },
    crumbs(x, y, floor, many, tones) {
      times(many, nth => add({
        kind: 'crumb', x: x + about(3), y: y + about(3), dx: about(48), dy: -20 - Math.random() * 60, floor: floor + Math.random() * 3,
        tone: tones[nth % tones.length], size: nth % 3 ? 1 : 2,
      }))
    },
    puff(x, y, many, tones, far) {
      times(many, nth => add({
        kind: 'dust', x: x + about(3), y: y - Math.random() * 2, dx: about(far), dy: -Math.random() * far * 0.5,
        tone: tones[nth % tones.length], size: 1 + Math.round(Math.random() * 1.6), age: Math.random() * 0.15,
      }))
    },
    sparks(x, y, many, far) {
      times(many, nth => {
        const turn = Math.random() * Math.PI * 2, fast = far * (0.3 + Math.random() * 0.7)
        add({ kind: 'spark', x, y, dx: Math.cos(turn) * fast, dy: Math.sin(turn) * fast, tone: RAMPS.gold[4 + nth % 2], age: Math.random() * 0.2 })
      })
    },
    poof(x, y, wide, tones) {
      times(9, nth => {
        const turn = nth / 9 * Math.PI * 2, far = wide * (1.6 + Math.random() * 1.2)
        add({
          kind: 'poof', x: x + Math.cos(turn) * wide * 0.35, y: y + Math.sin(turn) * wide * 0.2, dx: Math.cos(turn) * far,
          dy: Math.sin(turn) * far * 0.6 - 8, tone: tones[nth % tones.length], size: 3 + Math.round(Math.random() * wide * 0.12),
        })
      })
    },
    step(dt) {
      all = all.filter(speck => (speck.age += dt) < KINDS[speck.kind].last)
      for (const speck of all) {
        if (speck.age < 0) continue
        const { fall, holds, hops } = KINDS[speck.kind], keeps = Math.exp(-holds * dt)
        speck.dy += fall * dt; speck.dx *= keeps; speck.dy *= keeps
        speck.x += speck.dx * dt; speck.y += speck.dy * dt; speck.turn += speck.spins * dt
        // A petal does not fall, it sails from side to side.
        if (speck.kind === 'petal' && speck.dy > 0) speck.x += Math.sin(speck.turn) * 26 * dt
        if (speck.y <= speck.floor || speck.dy <= 0) continue
        if (speck.kind === 'drop') { speck.age = 9; continue }
        speck.y = speck.floor; speck.dy = Math.abs(speck.dy) > 16 ? -speck.dy * hops : 0; speck.dx *= 0.6
        // Whatever rolls comes to lie on its flat side.
        speck.spins = speck.dy === 0 ? 0 : speck.spins * 0.6
        if (speck.dy === 0) speck.turn = Math.round(speck.turn / Math.PI) * Math.PI
      }
    },
    draw(paper) {
      for (const { kind, x, y, dy, age, size, tone, rows, of, turn } of all) {
        if (age < 0) continue
        const left = KINDS[kind].last - age, [px, py] = [Math.round(x), Math.round(y)]
        paper.fillStyle = css(tone)
        if (kind === 'crown') {
          // It turns over in the air, and rolls out where it has come down.
          const art = toCanvas(crown), wide = Math.max(2, Math.round(art.width * (Math.abs(dy) > 1 ? Math.abs(Math.cos(age * 11)) : 1)))
          paper.drawImage(art, 0, 0, art.width, art.height, px - (wide >> 1), py - art.height, wide, art.height)
        } else if (kind === 'case' && of) {
          const step = Math.round(turn / Math.PI * 8), gone = Math.max(0, Math.ceil((1 - left / 0.4) * 4) / 4)
          const { art, x: ax, y: ay } = cases(of.kind, of.seed, step, gone)
          paper.drawImage(art, px - ax, py - ay - Math.round(BUILDS[of.kind].high * 0.42))
        } else if (kind === 'poof') {
          const r = Math.max(1, Math.round(size * (age < 0.1 ? 0.6 + age * 4 : 1 - (age - 0.1) / 0.32 * 0.9)))
          paper.fillRect(px - r, py - r + 1, r * 2, r * 2 - 2); paper.fillRect(px - r + 1, py - r, r * 2 - 2, r * 2)
        } else if (kind === 'bubble') {
          const r = Math.min(8, 3 + age * 22), bursts = left < 0.12
          if (bursts) {
            for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.4], [0, 1.4], [1.4, 0], [-1.4, 0]]) {
              paper.fillRect(Math.round(x + a * r), Math.round(y + b * r), 2, 2)
            }
            continue
          }
          for (let turn = 0; turn < 40; turn += 1) {
            paper.fillRect(Math.round(x + Math.cos(turn / 40 * Math.PI * 2) * r), Math.round(y + Math.sin(turn / 40 * Math.PI * 2) * r), 1, 1)
          }
          paper.fillRect(px - 4, py - 4, 2, 1)
          if (r > 7) { const letter = lettered(size * 3); write(paper, letter, px - (letter[0].length >> 1), py - (letter.length >> 1)) }
        } else if (rows) {
          // What has come to lie goes bit by bit, in a dark edge until then.
          if (left < 0.3 && Math.floor(age * 30) % 2) continue
          paper.fillStyle = css(kind === 'petal' ? RAMPS.pink[0] : RAMPS.black[0])
          write(paper, rows, px - (rows[0].length >> 1) + (kind === 'petal' ? 0 : 1), py - rows.length + 1)
          paper.fillStyle = css(tone); write(paper, rows, px - (rows[0].length >> 1), py - rows.length)
        } else { const wide = kind === 'spark' && Math.sin(age * 40 + x) > 0.2 ? 1 : left < 0.15 ? 1 : size; paper.fillRect(px, py, wide, wide) }
      }
    },
    clear() { all = [] },
  }
}
const crown = crownOf()
