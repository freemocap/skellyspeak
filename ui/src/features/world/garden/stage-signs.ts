import type { Box, Seen } from './stage-bugs'

/** The signs that beetles carry. They are elements of the page, so that what stands on them can be read by anybody, and are moved along
 * with whoever carries them, in whole pixels. None of them ever lies on another one or on somebody's face. */

/** `x` and `y` are its upper left corner, in CSS pixels, so that nothing moves when it grows: it glides to where it belongs from there.
 * Where one has been taken off its place stays empty, and the others stay where somebody was about to press them. */
interface Sign {
  bug: number
  word: number
  element: HTMLElement | null
  wide: number
  high: number
  x: number
  y: number
  placed: boolean
  fold: number
  written: string
}
/** How much there is between two signs, and between a sign and a face, in CSS pixels. */
const [APART, CLEAR_OF] = [4, 3]
/** How far the lowest sign of a king comes down over his shell. */
const KINGLY = 34
/** So much there is between a shell and its sign, and so far a sign may reach up over the feet of the row above it, in pixels of the picture. */
const [POLE, REACHES] = [4, 5]
/** How wide and high one is that nobody can measure. */
const USUAL = { wide: 90, high: 44 }
const NARROW = 700
/** Whoever does not quite meet a beetle with a finger has meant it as well, so far away from it. */
const NEAR = 14

export interface Signs {
  tag: (bug: number, word: number, element: HTMLElement | null) => void
  /** `unit` is how many CSS pixels there are to one of the picture, `width` how wide it is, and `apart` how far its rows are. `bows` is told
   * how far somebody has to go down on their knees for the sign to have room over their head. */
  place: (seen: readonly Seen[], unit: number, width: number, apart: number, seconds: number, bows: (bug: number, much: number) => void) => void
  /** From the back of whoever carries it to the middle of each sign, in pixels of the picture. */
  poles: (draw: (bug: number, x: number, y: number) => void) => void
  /** Whose sign or body is at this place or right beside it, in CSS pixels of the picture, and which of their words is meant. */
  at: (seen: readonly Seen[], x: number, y: number) => { bug: number; word: number } | null
  clear: () => void
}

export function createSigns(still: boolean): Signs {
  const signs = new Map<string, Sign>()
  let scale = 1
  const measured = ({ offsetWidth, offsetHeight }: HTMLElement) => ({ wide: offsetWidth || USUAL.wide, high: offsetHeight || USUAL.high })
  const resized = (entries: readonly ResizeObserverEntry[]) => {
    for (const { target } of entries) for (const sign of signs.values()) {
      if (sign.element && sign.element === target) Object.assign(sign, measured(sign.element))
    }
  }
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resized)
  const leave = (sign: Sign) => { if (sign.element) watch?.unobserve(sign.element); sign.element = null; sign.fold = 0 }
  const boxOf = ({ x, y, wide, high }: Sign): Box => ({ left: x, right: x + wide, top: y, bottom: y + high })
  const meet = (a: Box, b: Box, room = APART / 2) => a.left < b.right + room && b.left < a.right + room && a.top < b.bottom + room && b.top < a.bottom + room
  const wideOf = (line: readonly Sign[]) => line.reduce((sum, { wide }) => sum + wide + APART, -APART)
  const highOf = (line: readonly Sign[]) => Math.max(...line.map(({ high }) => high))
  const from = (box: Box, x: number, y: number) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom))

  interface Goal { sign: Sign; x: number; y: number }
  /** Puts them side by side around a middle, over a height. */
  const side = (line: readonly Sign[], middle: number, low: number): Goal[] => {
    let x = middle - wideOf(line) / 2; return line.map(sign => { const goal = { sign, x, y: low - sign.high }; x += sign.wide + APART; return goal })
  }
  /** What it carries is over its back, as low as its shell allows and as high as its row does. If that is over its eyes, it bows, and if it
   * cannot bow so far, the sign is behind its head, as far as the picture goes: whatever stands on it can always be read. */
  function carried({ back, face, foot, bow, bows }: Seen, mine: readonly Sign[], width: number, apart: number): { goals: Goal[]; bow: number } {
    const [wide, high] = [wideOf(mine), highOf(mine)], brow = (face.top - bow) * scale - CLEAR_OF, row = (foot - apart - REACHES) * scale
    const low = Math.max((back.y - bow - POLE) * scale, Math.max(row, 2) + high)
    const middle = Math.max(wide / 2 + 2, Math.min(back.x * scale, width - 2 - wide / 2))
    const needs = Math.ceil((low - brow) / scale)
    if (middle - wide / 2 > face.right * scale || needs <= 0) return { goals: side(mine, middle, low), bow: 0 }
    if (needs <= bows) return { goals: side(mine, middle, low), bow: needs }
    return { goals: side(mine, Math.min(width - 2 - wide / 2, face.right * scale + CLEAR_OF + wide / 2), low), bow: 0 }
  }
  /** A king has several lines of them: the lowest one behind his crown, and the others over it. */
  function kingly({ back, face }: Seen, mine: readonly Sign[], width: number): Goal[] {
    const per = width >= NARROW ? 3 : 2, first = mine.length % per || per, lines = [mine.slice(0, first)], goals: Goal[] = []
    const [right, crown] = [face.right * scale + CLEAR_OF, face.top * scale - CLEAR_OF]
    for (let nth = first; nth < mine.length; nth += per) lines.push(mine.slice(nth, nth + per))
    let low = Math.max(back.y * scale + KINGLY, lines.reduce((sum, line) => sum + highOf(line) + APART, 2))
    for (const line of lines) {
      const wide = wideOf(line)
      let middle = Math.min(back.x * scale, width - 2 - wide / 2)
      if (low > crown && middle - wide / 2 < right) { if (right + wide > width) low = crown; else middle = right + wide / 2 }
      goals.push(...side(line, middle, low))
      low = Math.min(low - highOf(line) - APART, crown)
    }
    return goals
  }

  return {
    tag(bug, word, element) {
      const name = `${bug} ${word}`, known = signs.get(name)
      if (known && known.element === element) return
      if (known) leave(known)
      if (!element) return
      signs.set(name, { bug, word, element, ...measured(element), x: 0, y: 0, placed: false, fold: 0, written: '' })
      watch?.observe(element)
      // Nobody sees it before it has a place.
      element.style.transform = 'scale(0)'
    },
    place(seen, unit, width, apart, dt, bows) {
      scale = unit
      for (const [name, { bug, element }] of signs) if (!element && !seen.some(one => one.bug.id === bug && one.meets)) signs.delete(name)
      const taken: Box[] = [], rank = ({ bug }: Seen) => bug.kind === 'king' ? 2 : bug.kind === 'gold' ? 1 : 0
      for (const one of [...seen].sort((a, b) => rank(b) - rank(a) || b.bug.at - a.bug.at)) {
        const { bug: { id, kind } } = one, mine = [...signs.values()].filter(({ bug }) => bug === id)
        if (!mine.some(({ element }) => element)) { bows(id, 0); continue }
        const { goals, bow } = kind === 'king' ? { goals: kingly(one, mine, width), bow: 0 } : carried(one, mine, width, apart)
        bows(id, one.meets ? bow : 0)
        for (const { sign, x, y } of goals) {
          const t = !sign.placed || still ? 1 : 1 - Math.exp(-dt * 15)
          sign.x += (x - sign.x) * t; sign.y += (y - sign.y) * t; sign.placed = true
        }
        // Whoever is in the way of a golden one or of the king takes its sign in until they have gone by.
        const free = !mine.some(sign => sign.element && taken.some(box => meet(boxOf(sign), box))), shown = one.meets && free
        for (const sign of mine) {
          if (!sign.element) continue
          sign.fold = still ? Number(shown) : Math.max(0, Math.min(free ? 1 : 0.5, sign.fold + (shown ? 1 : -1) * dt / 0.12))
          if (sign.fold > 0) taken.push(boxOf(sign))
          const written = sign.fold <= 0 ? 'scale(0)'
            : `translate(${Math.round(sign.x)}px, ${Math.round(sign.y)}px)${sign.fold < 1 ? ` scale(${sign.fold.toFixed(2)})` : ''}`
          if (written !== sign.written) { sign.written = written; sign.element.style.transform = written }
        }
      }
    },
    poles(draw) {
      for (const { bug, x, y, wide, high, fold } of signs.values()) if (fold > 0.2) {
        draw(bug, Math.round((x + wide / 2) / scale), Math.round((y + high / 2) / scale))
      }
    },
    at(seen, x, y) {
      let best: { bug: number; word: number; far: number } | null = null
      const offer = (bug: number, word: number | undefined, far: number) => {
        if (word !== undefined && far <= NEAR && (!best || far < best.far)) best = { bug, word, far }
      }
      for (const { bug: { id, words }, body, meets } of seen) {
        if (!meets) continue
        const mine = [...signs.values()].filter(sign => sign.bug === id && sign.fold > 0.5)
          .map(sign => ({ word: sign.word, far: from(boxOf(sign), x, y) })).sort((a, b) => a.far - b.far)
        for (const { word, far } of mine) offer(id, word, far)
        // On its body it is the word whose sign is nearest, and it counts a little less than a sign.
        offer(
          id, mine[0]?.word ?? words[0],
          from({ left: body.left * scale, right: body.right * scale, top: body.top * scale, bottom: body.bottom * scale }, x, y) + 0.5
        )
      }
      return best && { bug: (best as { bug: number }).bug, word: (best as { word: number }).word }
    },
    clear() { signs.forEach(leave); signs.clear(); watch?.disconnect() },
  }
}
