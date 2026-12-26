// The land without borders, and how far each language reaches on it. The rules are those of the planned map (tongues.ts).
import { DATA, LANGUAGES, type Language, type Level } from './data'

const { width: W, height: H, north: NORTH } = DATA.map, RAD = Math.PI / 180, EARTH = 6371
/** Every half degree: 0 is water, otherwise one more than the place of the strongest language in the list. */
const GROUND = (() => {
  const runs = Uint8Array.from(atob(DATA.map.runs), sign => sign.charCodeAt(0)), out = new Uint16Array(W * H)
  for (let index = 0, at = 0; index < runs.length; index += 3) { out.fill(runs[index] << 8 | runs[index + 1], at, at + runs[index + 2]); at += runs[index + 2] }
  return out
})()
export type Colors = 'languages' | 'support'

type Point = readonly [number, number, number]
const point = (lat: number, lon: number): Point => { const flat = Math.cos(lat * RAD); return [flat * Math.cos(lon * RAD), Math.sin(lat * RAD), flat * Math.sin(lon * RAD)] }
const HOMES = new Map(LANGUAGES.map(one => [one.code, one.homes.map(([lat, lon, reach, strength]) => ({ at: point(lat, lon), reach, strength }))]))
function strengthAt(code: string, at: Point): number {
  let most = 0
  for (const home of HOMES.get(code)!) {
    const share = Math.acos(Math.max(-1, Math.min(1, home.at[0] * at[0] + home.at[1] * at[1] + home.at[2] * at[2]))) * EARTH / home.reach
    if (share < 1) most = Math.max(most, home.strength * (1 - share * share) ** 2)
  }
  return most
}
const cell = (lat: number, lon: number): number => {
  const row = Math.floor((NORTH - lat) * 2), column = (Math.floor((lon + 180) * 2) % W + W) % W
  return row < 0 || row >= H ? 0 : GROUND[row * W + column]
}
/** What people speak at a place, from a share of the picture. At most four, the strongest first. */
export function heardAt(x: number, y: number): Language[] {
  const lat = NORTH - y * H / 2, lon = x * W / 2 - 180, first = cell(lat, lon)
  if (!first) return []
  const at = point(lat, lon), all = LANGUAGES.map(one => ({ one, much: strengthAt(one.code, at) })).filter(({ much }) => much > 0).sort((a, b) => b.much - a.much)
  return all.length ? all.filter(({ much }) => much >= all[0].much * 0.38).slice(0, 4).map(({ one }) => one) : [LANGUAGES[first - 1]]
}

type Tone = readonly [number, number, number]
const hex = (text: string) => [1, 3, 5].map(at => parseInt(text.slice(at, at + 2), 16)) as unknown as Tone
const tone = (name: string): Tone => hex(getComputedStyle(document.documentElement).getPropertyValue(name).trim())
const mixed = (from: Tone, to: Tone, share: number) => from.map((value, index) => Math.round(value + (to[index] - value) * share)) as unknown as Tone
/** The same roughness every time. */
const rough = (x: number, y: number, salt: number) => { let n = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(salt, 1274126177); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296 }

/** A color for each language, so that no two that meet look alike. The largest choose first. */
const INKS = ['#d94a5f', '#e98a3f', '#55a83f', '#9a5fc8', '#1fa08e', '#dcb02c', '#5b78d8', '#dd72b0', '#8f9d3a', '#c8662f', '#e8a38c', '#3f93b8', '#b24a88', '#c9a45c'].map(hex)
const INK: readonly Tone[] = (() => {
  const size = new Uint32Array(LANGUAGES.length + 1), beside = Array.from({ length: LANGUAGES.length + 1 }, () => new Set<number>())
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const here = GROUND[y * W + x]; if (!here) continue
    size[here] += 1
    // Three cells wide, so that islands and narrow water count as meeting as well.
    for (const [dx, dy] of [[1, 0], [0, 1], [3, 0], [0, 3], [2, 2], [-2, 2]]) { const there = y + dy < H ? GROUND[(y + dy) * W + (x + dx + W) % W] : 0; if (there && there !== here) { beside[here].add(there); beside[there].add(here) } }
  }
  const chosen = new Int16Array(LANGUAGES.length + 1).fill(-1), used = new Uint16Array(INKS.length)
  const order = LANGUAGES.map((_, index) => index + 1).sort((a, b) => size[b] - size[a])
  for (const one of order) {
    const near = new Uint16Array(INKS.length); for (const other of beside[one]) if (chosen[other] >= 0) near[chosen[other]] += 1
    let best = 0; for (let ink = 1; ink < INKS.length; ink += 1) if (near[ink] < near[best] || (near[ink] === near[best] && used[ink] < used[best])) best = ink
    chosen[one] = best; used[best] += 1
  }
  return [INKS[0], ...LANGUAGES.map((_, index) => INKS[chosen[index + 1]])]
})()

/** Paints any part of the world. `land` gives the color for the language that is strongest at a place. */
function fill(canvas: HTMLCanvasElement, columns: number, rows: number, view: { left: number; top: number; step: number }, land: (found: number, lat: number, lon: number) => Tone): void {
  canvas.width = columns; canvas.height = rows
  const paint = canvas.getContext('2d')!, picture = paint.createImageData(columns, rows), sea = tone('--sea'), shore = tone('--shore')
  for (let y = 0; y < rows; y += 1) for (let x = 0; x < columns; x += 1) {
    const lat = view.top - (y + 0.5) * view.step, lon = view.left + (x + 0.5) * view.step
    let found = cell(lat, lon), color = sea
    if (found) {
      // Where two languages meet there is no line: they run into each other.
      const wide = 0.9, there = cell(lat + (rough(x, y, 1) - 0.5) * 2 * wide, lon + (rough(x, y, 2) - 0.5) * 2 * wide)
      if (there) found = there
      color = land(found, lat, lon)
    } else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => cell(lat + dy * Math.max(0.5, view.step), lon + dx * Math.max(0.5, view.step)))) color = shore
    picture.data.set([...color, 255], (y * columns + x) * 4)
  }
  paint.putImageData(picture, 0, 0)
}
/** All land, either by the language that is strongest there or by how far that one is supported. */
export function paintWorld(canvas: HTMLCanvasElement, by: Colors, lit: Level | null): void {
  const tones = { full: tone('--full'), partial: tone('--partial'), text: tone('--text'), unsupported: tone('--none') }, faint = tone('--faint')
  fill(canvas, W, H, { left: -180, top: NORTH, step: 0.5 }, found => { const { level } = LANGUAGES[found - 1]; return by === 'languages' ? INK[found] : lit && level !== lit ? faint : tones[level] })
}

export interface Label { one: Language; x: number; y: number; size: number }
/** Names for the largest areas, where they fit, in shares of the picture. `width` is how wide it is shown. */
export function labels(width: number): Label[] {
  const seen = new Uint8Array(W * H), areas: { one: number; cells: number[] }[] = []
  for (let start = 0; start < seen.length; start += 1) {
    const one = GROUND[start]; if (!one || seen[start]) continue
    const cells = [start]; seen[start] = 1
    for (let index = 0; index < cells.length; index += 1) {
      const here = cells[index], x = here % W
      for (const next of [x ? here - 1 : -1, x < W - 1 ? here + 1 : -1, here - W, here + W]) if (next >= 0 && next < seen.length && !seen[next] && GROUND[next] === one) { seen[next] = 1; cells.push(next) }
    }
    if (cells.length > 60) areas.push({ one, cells })
  }
  areas.sort((a, b) => b.cells.length - a.cells.length)
  const ruler = document.createElement('canvas').getContext('2d')!, scale = width / W, taken: [number, number, number, number][] = [], out: Label[] = []
  for (const { one, cells } of areas) {
    const size = Math.max(10, Math.min(21, Math.sqrt(cells.length) * 0.36 * Math.max(0.62, scale))), { own } = LANGUAGES[one - 1], text = own.split(' · ')[0]
    ruler.font = `600 ${size}px Plex, 'Segoe UI', sans-serif`
    const wide = ruler.measureText(text).width + 4, tall = size * 1.25
    if (wide > Math.sqrt(cells.length) * scale * 2.6) continue
    // The middle of the widest stretch near the middle of the area.
    const rows = new Map<number, number[]>(); for (const at of cells) { const y = Math.floor(at / W); (rows.get(y) ?? rows.set(y, []).get(y)!).push(at % W) }
    const middle = cells.reduce((sum, at) => sum + Math.floor(at / W), 0) / cells.length
    let best = { score: -Infinity, x: 0, y: 0 }
    for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let from = 0, i = 1; i <= xs.length; i += 1) if (i === xs.length || xs[i] !== xs[i - 1] + 1) { const long = i - from, score = long - Math.abs(y - middle) * 1.4; if (score > best.score) best = { score, x: (xs[from] + xs[i - 1]) / 2 + 0.5, y: y + 0.5 }; from = i } }
    const x = Math.max(wide / 2, Math.min(width - wide / 2, best.x * scale)), y = Math.max(tall / 2 + 1, Math.min(H * scale - tall / 2, best.y * scale)), box: [number, number, number, number] = [x - wide / 2, y - tall / 2, x + wide / 2, y + tall / 2]
    if (taken.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue
    taken.push(box); out.push({ one: LANGUAGES[one - 1], x: x / width, y: y / (H * scale), size })
  }
  return out
}

/** Where one language is spoken, with enough around it to see which part of the world that is. */
export function paintPlace(canvas: HTMLCanvasElement, one: Language, columns: number, rows: number): { x: number; y: number } | null {
  // The middle is found around the globe, so that a language on both sides of the 180th degree stays in one piece.
  const sum = one.homes.reduce(([x, y], [, lon, reach]) => [x + Math.cos(lon * RAD) * reach, y + Math.sin(lon * RAD) * reach], [0, 0]), middle = Math.atan2(sum[1], sum[0]) / RAD
  const away = (lon: number) => ((lon - middle + 540) % 360 + 360) % 360 - 180
  let west = 180, east = -180, south = 90, north = -90
  for (const [lat, lon, reach] of one.homes) { const up = reach / 111, side = up / Math.max(0.2, Math.cos(lat * RAD)); west = Math.min(west, away(lon) - side); east = Math.max(east, away(lon) + side); south = Math.min(south, lat - up); north = Math.max(north, lat + up) }
  const step = Math.min(360 / columns, Math.max(105 / columns, (east - west) * 2.2 / columns, (north - south) * 2 / rows))
  const whole = step * columns >= 359, left = whole ? -180 : middle + (west + east) / 2 - step * columns / 2, height = step * rows
  const top = Math.min(NORTH, Math.max(NORTH - H / 2 + height, (north + south) / 2 + height / 2)), land = tone('--faint'), glow = tone('--here')
  let spots = 0
  fill(canvas, columns, rows, { left, top, step }, (_, lat, lon) => { const much = Math.min(1, strengthAt(one.code, point(lat, lon)) * 2.2); if (much > 0.3) spots += 1; return much > 0 ? mixed(land, glow, 0.35 + 0.65 * much) : land })
  // So small an area needs a ring around it to be found.
  return spots < 90 && !whole ? { x: ((west + east) / 2 + middle - left) / (step * columns), y: (top - (north + south) / 2) / height } : null
}
