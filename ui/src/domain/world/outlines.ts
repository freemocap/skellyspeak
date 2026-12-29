/** The outlines of the real world: every coast, lake and larger river, from Natural Earth (1:10 million, public
 * domain), about half a kilometer exact. `ui/tools/survey-earth.ts` writes them, and everything that needs to know
 * where land is, at whatever scale, fills them in for itself. */

/** So many steps of the file make one degree. */
export const STEPS = 200
/** Rivers come in nine sizes, from a brook to the Amazon. */
export const LARGEST_RIVER = 9
const [LAND, LAKE] = [0, 1]

/** One closed outline, or the line of a river, in degrees. */
export interface Outline {
  /** 0 is land and 1 a lake; whatever is higher is a river of that size less one. */
  kind: number
  lon: Float32Array
  lat: Float32Array
  west: number
  east: number
  south: number
  north: number
}

/** A window on the world: so many cells of `step` degrees each, from its upper left corner on. */
export interface Window {
  west: number
  north: number
  /** Degrees for one cell, across and down. */
  across: number
  down: number
  width: number
  height: number
}

// --- The file: for each outline its kind, how many points it has, the first of them, and then the way from one to the next. ---

export interface Drawn { kind: number; points: readonly (readonly [number, number])[] }

export function encodeOutlines(all: readonly Drawn[]): Uint8Array {
  const bytes: number[] = []
  const count = (value: number) => { let left = value; while (left > 127) { bytes.push((left & 127) | 128); left = Math.floor(left / 128) } bytes.push(left) }
  const way = (value: number) => count(value < 0 ? -value * 2 - 1 : value * 2)
  count(all.length)
  for (const { kind, points } of all) {
    count(kind); count(points.length)
    let [x, y] = [0, 0]
    for (const [lon, lat] of points) {
      const [a, b] = [Math.round(lon * STEPS), Math.round(lat * STEPS)]
      way(a - x); way(b - y); [x, y] = [a, b]
    }
  }
  return Uint8Array.from(bytes)
}

/** Reads the file, one outline after the other. */
function* eachOutline(bytes: Uint8Array): Generator<Outline, void, void> {
  let at = 0
  const count = () => { let [value, times] = [0, 1]; for (;;) { const byte = bytes[at]; if (byte === undefined) throw new Error('The outlines of the world end too early.'); at += 1; value += (byte & 127) * times; if (byte < 128) return value; times *= 128 } }
  const way = () => { const value = count(); return value % 2 ? -(value + 1) / 2 : value / 2 }
  for (let left = count(); left > 0; left -= 1) {
    const kind = count(), size = count()
    const lon = new Float32Array(size), lat = new Float32Array(size)
    let [x, y, west, east, south, north] = [0, 0, Infinity, -Infinity, Infinity, -Infinity]
    for (let nth = 0; nth < size; nth += 1) {
      x += way(); y += way()
      lon[nth] = x / STEPS; lat[nth] = y / STEPS
      west = Math.min(west, x); east = Math.max(east, x); south = Math.min(south, y); north = Math.max(north, y)
    }
    yield { kind, lon, lat, west: west / STEPS, east: east / STEPS, south: south / STEPS, north: north / STEPS }
  }
}
export const decodeOutlines = (bytes: Uint8Array): Outline[] => [...eachOutline(bytes)]

/** So many points are read at a time. */
const AT_ONCE = 8000
/** The ones that reach into a window, for whoever needs no others. */
export function* outlinesNear(bytes: Uint8Array, { west, north, across, down, width, height }: Window): Generator<void, Outline[], void> {
  const near: Outline[] = [], south = north - down * height, east = west + across * width
  let read = 0
  for (const one of eachOutline(bytes)) {
    if (one.south < north && one.north > south && [-360, 0, 360].some(turn => one.west + turn < east && one.east + turn > west)) near.push(one)
    if ((read += one.lon.length) > AT_ONCE) { read = 0; yield }
  }
  return near
}

export const isRiver = ({ kind }: Outline): boolean => kind > LAKE
export const sizeOfRiver = ({ kind }: Outline): number => kind - LAKE

// --- Filling them in ---

/** Lines across each cell, one below the other. Across, everything is exact. */
const LINES = 3

/** How much of every cell of a window lies inside of these outlines, from 0 to 1. Of two outlines inside each other the
 * inner one is a hole, as islands are in a lake. */
function fill(outlines: readonly Outline[], { west, north, across, down, width, height }: Window, share: Float32Array): void {
  const rows: number[][] = Array.from({ length: height * LINES }, () => [])
  const step = down / LINES
  const south = north - height * down, east = west + width * across
  for (const one of outlines) {
    if (one.south >= north || one.north <= south) continue
    // The world goes on beyond its edge.
    for (const turn of [-360, 0, 360]) {
      if (one.west + turn >= east || one.east + turn <= west) continue
      const { lon, lat } = one, size = lon.length
      let [x1, y1] = [lon[size - 1] + turn, lat[size - 1]]
      for (let nth = 0; nth < size; nth += 1) {
        const [x2, y2] = [lon[nth] + turn, lat[nth]]
        if (y1 !== y2) {
          const [top, bottom] = y1 > y2 ? [y1, y2] : [y2, y1]
          // Every line whose latitude lies between the two ends.
          const first = Math.max(0, Math.ceil((north - top) / step - 0.5)), last = Math.min(rows.length - 1, Math.ceil((north - bottom) / step - 0.5) - 1)
          for (let row = first; row <= last; row += 1) {
            const y = north - (row + 0.5) * step
            rows[row].push((x1 + (y - y1) / (y2 - y1) * (x2 - x1) - west) / across)
          }
        }
        [x1, y1] = [x2, y2]
      }
    }
  }
  rows.forEach((cuts, row) => {
    if (cuts.length === 0) return
    cuts.sort((one, other) => one - other)
    const line = Math.floor(row / LINES) * width
    for (let nth = 0; nth + 1 < cuts.length; nth += 2) {
      const from = Math.max(0, cuts[nth]), to = Math.min(width, cuts[nth + 1])
      if (to <= from) continue
      const [first, last] = [Math.floor(from), Math.min(width - 1, Math.floor(to))]
      if (first === last) { share[line + first] += (to - from) / LINES; continue }
      share[line + first] += (first + 1 - from) / LINES
      for (let cell = first + 1; cell < last; cell += 1) share[line + cell] += 1 / LINES
      share[line + last] += (to - last) / LINES
    }
  })
}

/** How much of every cell of a window is land, from 0 to 1: inside a coast, and in no lake. */
export function landIn(outlines: readonly Outline[], window: Window): Float32Array {
  const size = window.width * window.height
  const land = new Float32Array(size), water = new Float32Array(size)
  fill(outlines.filter(({ kind }) => kind === LAND), window, land)
  fill(outlines.filter(({ kind }) => kind === LAKE), window, water)
  for (let nth = 0; nth < size; nth += 1) land[nth] = Math.max(0, Math.min(1, land[nth] - water[nth]))
  return land
}

/** How far every cell is from the shore, in cells: above 0 on land and below it in water. `far` is as far as anybody
 * wants to know. */
export function shoreIn(land: Float32Array, width: number, height: number, far: number): Float32Array {
  const [inside, outside] = [new Float32Array(land.length), new Float32Array(land.length)]
  // Next to a shore the share of land says how far it still is.
  const edge = (nth: number, x: number, y: number) => {
    const here = land[nth] >= 0.5
    return x > 0 && land[nth - 1] >= 0.5 !== here || x < width - 1 && land[nth + 1] >= 0.5 !== here || y > 0 && land[nth - width] >= 0.5 !== here || y < height - 1 && land[nth + width] >= 0.5 !== here
  }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const nth = y * width + x, is = land[nth] >= 0.5
    const near = edge(nth, x, y)
    inside[nth] = !is ? 0 : near ? Math.min(1, land[nth]) : far
    outside[nth] = is ? 0 : near ? Math.min(1, 1 - land[nth]) : far
  }
  for (const away of [inside, outside]) {
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const nth = y * width + x
      let least = away[nth]
      if (least === 0) continue
      if (x > 0) least = Math.min(least, away[nth - 1] + 1)
      if (y > 0) {
        least = Math.min(least, away[nth - width] + 1)
        if (x > 0) least = Math.min(least, away[nth - width - 1] + 1.41)
        if (x < width - 1) least = Math.min(least, away[nth - width + 1] + 1.41)
      }
      away[nth] = least
    }
    for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) {
      const nth = y * width + x
      let least = away[nth]
      if (least === 0) continue
      if (x < width - 1) least = Math.min(least, away[nth + 1] + 1)
      if (y < height - 1) {
        least = Math.min(least, away[nth + width] + 1)
        if (x < width - 1) least = Math.min(least, away[nth + width + 1] + 1.41)
        if (x > 0) least = Math.min(least, away[nth + width - 1] + 1.41)
      }
      away[nth] = least
    }
  }
  return inside.map((deep, nth) => deep - outside[nth])
}
