import { blank, bytesIn, css, letGo } from '../art/canvas'
import { RAMPS, channels } from '../art/palette'
import { FLIES } from './night'

/** What has been said into the megaphone, as large letters that fly out of it. They are written by the page itself, in whatever script it
 * is, and then cut into pixels. Nobody ever takes a word apart into its letters, since many scripts join them: it moves in slices. */

interface Place { x: number; y: number }
type Doing = 'comes' | 'flies' | 'falls'
interface Word { art: HTMLCanvasElement; x: number; y: number; age: number; doing: Doing; from: Place; to: () => Place; floor: number }
/** So high a line of it is, in pixels of the picture, and so wide one slice. */
const [HIGH, SLICE] = [22, 7]
const FALLS = 1.1

export interface Words {
  says: (text: string, from: Place, most: number, floor: number) => void
  /** The last one goes to somebody. It says whether there is one. */
  flies: (to: () => Place) => boolean
  falls: () => void
  step: (seconds: number) => void
  draw: (paper: CanvasRenderingContext2D) => void
  bytes: () => number
  clear: () => void
}

/** `font` is what the page writes with. */
export function createWords(font: () => string, still: boolean): Words {
  let words: Word[] = []
  const done = (word: Word) => letGo(word.art)

  /** Writes it once, light with a dark edge, and nothing between the two. */
  function written(text: string, most: number): HTMLCanvasElement | null {
    let size = 17
    const measure = blank(4, 4).paint
    if (!measure) return null
    measure.font = `600 ${size}px ${font()}`
    const wide = measure.measureText(text).width
    if (wide > most) size = Math.max(9, Math.floor(size * most / wide))
    measure.font = `600 ${size}px ${font()}`
    const { art, paint } = blank(Math.ceil(measure.measureText(text).width) + 8, HIGH)
    if (!paint) return null
    paint.font = measure.font; paint.textBaseline = 'middle'; paint.textAlign = 'center'; paint.fillStyle = css(RAMPS.cream[5])
    paint.fillText(text, art.width / 2, HIGH / 2 + 1)
    const image = paint.getImageData(0, 0, art.width, HIGH), { data } = image
    const inked = Uint8Array.from({ length: art.width * HIGH }, (_, n) => data[n * 4 + 3] > 96 ? 1 : 0)
    const [top, low, edge] = [RAMPS.cream[5], RAMPS.gold[4], RAMPS.black[0]]
    for (let y = 0; y < HIGH; y += 1) for (let x = 0; x < art.width; x += 1) {
      const n = y * art.width + x
      let near = false
      if (!inked[n]) for (let dy = -1; dy <= 1 && !near; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (
        x + dx >= 0 && x + dx < art.width && y + dy >= 0 && y + dy < HIGH && inked[n + dy * art.width + dx]
      ) {
        near = true
      }
      const [r, g, b] = inked[n] ? channels(y > HIGH * 0.55 ? low : top) : channels(edge)
      data[n * 4] = r; data[n * 4 + 1] = g; data[n * 4 + 2] = b; data[n * 4 + 3] = inked[n] || near ? 255 : 0
    }
    paint.putImageData(image, 0, 0)
    return art
  }
  const waiting = () => [...words].reverse().find(({ doing }) => doing === 'comes')

  return {
    says(text, from, most, floor) {
      const art = written(text.trim(), most)
      if (!art) return
      for (const word of words) if (word.doing === 'comes') { word.doing = 'falls'; word.age = 0; word.from = { x: word.x, y: word.y } }
      words.push({ art, x: from.x, y: from.y, age: 0, doing: 'comes', from, to: () => from, floor })
    },
    flies(to) {
      const word = waiting()
      if (!word) return false
      word.doing = 'flies'; word.age = 0; word.from = { x: word.x, y: word.y }; word.to = to
      return true
    },
    falls() { const word = waiting(); if (word) { word.doing = 'falls'; word.age = 0; word.from = { x: word.x, y: word.y } } },
    step(dt) {
      for (const word of words) {
        word.age += dt
        if (word.doing === 'comes') {
          // Out of the horn, and then it hangs in the air for a moment.
          const t = Math.min(1, word.age / 0.3), far = 1 - (1 - t) ** 3
          word.x = word.from.x + far * (word.art.width / 2 + 14) + word.age * 6; word.y = word.from.y - far * 4
          if (word.age > 2.4) { word.doing = 'falls'; word.age = 0; word.from = { x: word.x, y: word.y } }
        }
      }
      const gone = words.filter(({ doing, age }) => doing === 'flies' ? age >= FLIES : doing === 'falls' && age >= (still ? 0.4 : FALLS))
      if (gone.length > 0) { gone.forEach(done); words = words.filter(word => !gone.includes(word)) }
    },
    draw(paper) {
      for (const { art, x, y, age, doing, from, to, floor } of words) {
        const many = Math.ceil(art.width / SLICE), grows = doing === 'comes' ? Math.min(1, 0.25 + age / 0.18) : 1
        for (let nth = 0; nth < many; nth += 1) {
          const left = nth * SLICE, wide = Math.min(SLICE, art.width - left), own = from.x - art.width / 2 + left
          let [px, py, tall] = [x - art.width / 2 * grows + left * grows, y + (still ? 0 : Math.sin(age * 9 - nth * 0.55) * 2.4), HIGH * grows]
          if (doing === 'flies') {
            // The end that is nearer goes first.
            const t = Math.max(0, Math.min(1, (age / FLIES - (1 - (nth + 1) / many) * 0.35) / 0.65)), s = t * t, goal = to()
            px = own + (goal.x - own) * s; py = from.y + (goal.y - from.y) * s - Math.sin(t * Math.PI) * 9; tall = Math.round(HIGH * (1 - s * 0.55))
          } else if (doing === 'falls') {
            const t = Math.max(0, age - nth * 0.028), drop = Math.max(8, floor - from.y - 4), falls = Math.sqrt(2 * drop / 420)
            const after = t - falls
            py = from.y + (after < 0 ? 210 * t * t : drop - Math.abs(Math.sin(Math.min(Math.PI, after * 11))) * 9 * Math.exp(-after * 5))
            px = own + Math.sin(nth * 2.4) * Math.min(1, t * 2) * 5
            if (age > FALLS - 0.3 && Math.floor(age * 30 + nth) % 2) continue
          }
          paper.drawImage(
            art, left, 0, wide, HIGH, Math.round(px), Math.round(py - tall / 2),
            Math.max(1, Math.round(wide * (doing === 'comes' ? grows : 1) + (grows < 1 ? 1 : 0))), Math.max(1, Math.round(tall))
          )
        }
      }
    },
    bytes: () => bytesIn(...words.map(({ art }) => art)),
    clear() { words.forEach(done); words = [] },
  }
}
