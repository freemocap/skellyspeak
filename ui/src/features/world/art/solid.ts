import { CLEAR, type Color } from './palette'

/** Solid things in a few pixels. A relief is a small picture that knows how near everything in it is: rods
 * and skins are laid into it in any order, and the nearest one shows. Only at the end they get their flat
 * colors, and a dark line wherever one thing passes in front of another. That is quick enough to pose a
 * whole skeleton anew for every frame. Down the picture is down, and `z` comes toward the viewer. */

export type Spot = readonly [number, number, number]

/** Which way somebody or something is turned: its own right hand side, straight ahead of it, and up. */
export interface Frame { at: Spot; right: Spot; ahead: Spot; up: Spot }

export const plus = (a: Spot, b: Spot, k = 1): Spot => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const minus = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a: Spot, k: number): Spot => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Spot, b: Spot): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Spot, b: Spot): Spot => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const long = (a: Spot): number => Math.sqrt(dot(a, a))
export const unit = (a: Spot): Spot => { const size = long(a); return size < 1e-9 ? [0, 0, 1] : times(a, 1 / size) }
export const between = (a: Spot, b: Spot, t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** `a` without whatever of it goes along `b`, which is one long. */
export const across = (a: Spot, b: Spot): Spot => plus(a, b, -dot(a, b))
/** `a` turned around `b`, which is one long. */
export const spun = (a: Spot, b: Spot, turn: number): Spot => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return plus(plus(times(a, c), cross(b, a), s), b, dot(a, b) * (1 - c))
}
export const inFrame = ({ at, right, ahead, up }: Frame, [a, b, c]: Spot): Spot => [
  at[0] + right[0] * a + ahead[0] * b + up[0] * c,
  at[1] + right[1] * a + ahead[1] * b + up[1] * c,
  at[2] + right[2] * a + ahead[2] * b + up[2] * c,
]

/** The skin of something solid, in its own measure: spots (right, ahead, up), which way each of them faces,
 * and three of them for every corner of it. */
export interface Skin { readonly spots: Float32Array; readonly facing: Float32Array; readonly corners: Uint16Array }

/** What a thing is made of: its colors from shade to light, and the line around it. */
export interface Stuff { readonly tones: readonly Color[]; readonly line: Color; /** For something that is as dark or as bright everywhere. */ readonly flat?: true }

/** The sun stands behind the viewer's left shoulder. Whatever he looks at throws some light back at him. */
const SUN = unit([-0.42, -0.66, 0.62])
const SHINE = unit([0.94, 0.12, 0.2])
const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], v => (v + 0.5) / 16 - 0.5)
const FAR = -1e9

export class Relief {
  readonly near: Float32Array
  readonly sun: Float32Array
  readonly shine: Float32Array
  readonly stuff: Uint8Array
  readonly part: Uint8Array
  private spots = new Float32Array(0)
  /** For each spot of a skin, the first column and the last one whose middle is not before or after it, and the same for its rows. */
  private around = new Int32Array(0)
  /** The part of it that has anything in it: left, top, right and bottom. */
  private box = [Infinity, Infinity, -1, -1]
  /** The inked region from the previous frame so `ink()` only clears touched rows. */
  private inked = [Infinity, Infinity, -1, -1]

  constructor(readonly width: number, readonly height: number) {
    const size = width * height
    this.near = new Float32Array(size).fill(FAR)
    this.sun = new Float32Array(size)
    this.shine = new Float32Array(size)
    this.stuff = new Uint8Array(size)
    this.part = new Uint8Array(size)
  }

  clear(): void {
    const [left, top, right, bottom] = this.box
    if (right >= left && bottom >= top) {
      const { width, near, stuff, part } = this
      const x0 = Math.max(0, left), x1 = Math.min(width - 1, right) + 1
      const y0 = Math.max(0, top), y1 = Math.min(this.height - 1, bottom)
      for (let y = y0; y <= y1; y += 1) {
        const start = y * width + x0, end = y * width + x1
        near.fill(FAR, start, end)
        stuff.fill(0, start, end)
        part.fill(0, start, end)
      }
    }
    this.box = [Infinity, Infinity, -1, -1]
  }
  private reach(left: number, top: number, right: number, bottom: number): void {
    const { box } = this
    if (right < left || bottom < top) return
    box[0] = Math.min(box[0], left); box[1] = Math.min(box[1], top); box[2] = Math.max(box[2], right); box[3] = Math.max(box[3], bottom)
  }

  /** From one end to the other, thicker at both ends than between them if `knob` says so. */
  rod(a: Spot, b: Spot, thick: number, knob: number, stuff: number, part: number, lit = 1): void {
    const { width, height, near } = this
    const wide = Math.max(thick, knob)
    const [left, right] = [Math.max(0, Math.floor(Math.min(a[0], b[0]) - wide)), Math.min(width - 1, Math.ceil(Math.max(a[0], b[0]) + wide))]
    const [top, bottom] = [Math.max(0, Math.floor(Math.min(a[1], b[1]) - wide)), Math.min(height - 1, Math.ceil(Math.max(a[1], b[1]) + wide))]
    this.reach(left, top, right, bottom)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const seen = ux * ux + uy * uy
    const size = Math.sqrt(seen + uz * uz) || 1
    const dx = ux / size, dy = uy / size, dz = uz / size
    for (let y = top; y <= bottom; y += 1) for (let x = left; x <= right; x += 1) {
      const px = x + 0.5 - a[0], py = y + 0.5 - a[1]
      const t = seen < 0.05 ? (uz > 0 ? 1 : 0) : Math.max(0, Math.min(1, (px * ux + py * uy) / seen))
      const ex = px - ux * t, ey = py - uy * t
      const end = (t * 2 - 1) ** 2
      const r = thick + (knob - thick) * end * end
      const off = ex * ex + ey * ey
      if (off >= r * r) continue
      const high = Math.sqrt(r * r - off)
      const z = a[2] + uz * t + high
      const n = y * width + x
      if (z <= near[n]) continue
      let nx = ex / r, ny = ey / r, nz = high / r
      if (t > 0 && t < 1) {
        // The side of a rod never faces along it.
        const along = nx * dx + ny * dy + nz * dz
        nx -= dx * along; ny -= dy * along; nz -= dz * along
        const k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
        nx *= k; ny *= k; nz *= k
      }
      near[n] = z
      this.stuff[n] = stuff
      this.part[n] = part
      this.sun[n] = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) * lit
      this.shine[n] = Math.max(0, nx * SHINE[0] + ny * SHINE[1] + nz * SHINE[2]) * lit
    }
  }

  /** A skin where `frame` puts it, `size` pixels for each of its units. `paint` says what each spot of it is
   * made of, by where that is on the thing itself, so that whatever is drawn on it turns along. */
  skin({ spots, facing, corners }: Skin, { at, right, ahead, up }: Frame, size: number, part: number, paint: (a: number, b: number, c: number) => number): void {
    const { width, height, near } = this
    const count = spots.length / 3
    if (this.spots.length < count * 5) { this.spots = new Float32Array(count * 5); this.around = new Int32Array(count * 4) }
    const seen = this.spots, around = this.around
    const [x0, y0, z0] = at, [rx, ry, rz] = right, [fx, fy, fz] = ahead, [ux, uy, uz] = up
    for (let n = 0, from = 0, to = 0, edge = 0; n < count; n += 1, from += 3, to += 5, edge += 4) {
      const a = spots[from], b = spots[from + 1], c = spots[from + 2]
      const fa = facing[from], fb = facing[from + 1], fc = facing[from + 2]
      const nx = fa * rx + fb * fx + fc * ux, ny = fa * ry + fb * fy + fc * uy, nz = fa * rz + fb * fz + fc * uz
      seen[to] = x0 + size * (a * rx + b * fx + c * ux)
      seen[to + 1] = y0 + size * (a * ry + b * fy + c * uy)
      seen[to + 2] = z0 + size * (a * rz + b * fz + c * uz)
      seen[to + 3] = nx * SUN[0] + ny * SUN[1] + nz * SUN[2]
      seen[to + 4] = nx * SHINE[0] + ny * SHINE[1] + nz * SHINE[2]
      const x = seen[to] - 0.5, y = seen[to + 1] - 0.5
      around[edge] = Math.ceil(x); around[edge + 1] = Math.floor(x); around[edge + 2] = Math.ceil(y); around[edge + 3] = Math.floor(y)
    }
    const { sun, shine, stuff: stuffs, part: parts, box } = this
    let [first, highest, farthest, lowest] = box
    for (let corner = 0; corner < corners.length; corner += 3) {
      const i = corners[corner], j = corners[corner + 1], k = corners[corner + 2], a = i * 4, b = j * 4, c = k * 4
      // Most corners of something small lie between the pixels, and are over with here.
      let left = around[a], last = around[a + 1]
      if (around[b] < left) left = around[b]
      if (around[c] < left) left = around[c]
      if (around[b + 1] > last) last = around[b + 1]
      if (around[c + 1] > last) last = around[c + 1]
      if (left < 0) left = 0
      if (last >= width) last = width - 1
      if (left > last) continue
      let top = around[a + 2], low = around[a + 3]
      if (around[b + 2] < top) top = around[b + 2]
      if (around[c + 2] < top) top = around[c + 2]
      if (around[b + 3] > low) low = around[b + 3]
      if (around[c + 3] > low) low = around[c + 3]
      if (top < 0) top = 0
      if (low >= height) low = height - 1
      if (top > low) continue
      const ax = seen[i * 5], ay = seen[i * 5 + 1], bx = seen[j * 5], by = seen[j * 5 + 1], cx = seen[k * 5], cy = seen[k * 5 + 1]
      const acx = cx - ax, acy = cy - ay, abx = bx - ax, aby = by - ay, area = abx * acy - acx * aby
      if (area > -1e-6 && area < 1e-6) continue
      if (left < first) first = left
      if (top < highest) highest = top
      if (last > farthest) farthest = last
      if (low > lowest) lowest = low
      const az = seen[i * 5 + 2], bz = seen[j * 5 + 2], cz = seen[k * 5 + 2]
      for (let y = top; y <= low; y += 1) {
        const down = y + 0.5 - ay, acd = acx * down, abd = abx * down
        for (let x = left, n = y * width + left; x <= last; x += 1, n += 1) {
          const along = x + 0.5 - ax, v = (along * acy - acd) / area, w = (abd - along * aby) / area, u = 1 - v - w
          if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue
          const z = u * az + v * bz + w * cz
          if (z <= near[n]) continue
          const stuff = paint(u * spots[i * 3] + v * spots[j * 3] + w * spots[k * 3], u * spots[i * 3 + 1] + v * spots[j * 3 + 1] + w * spots[k * 3 + 1], u * spots[i * 3 + 2] + v * spots[j * 3 + 2] + w * spots[k * 3 + 2])
          if (!stuff) continue
          near[n] = z
          stuffs[n] = stuff
          parts[n] = part
          sun[n] = Math.max(0, u * seen[i * 5 + 3] + v * seen[j * 5 + 3] + w * seen[k * 5 + 3])
          shine[n] = Math.max(0, u * seen[i * 5 + 4] + v * seen[j * 5 + 4] + w * seen[k * 5 + 4])
        }
      }
    }
    this.reach(first, highest, farthest, lowest)
  }

  /** A star with four points that always shines straight at the viewer, each of its rays in two halves.
   * It stands `over` whatever it shines on. */
  star(at: Spot, wide: number, high: number, over: number, stuff: number, part: number): void {
    const { width, height, near } = this
    const [cx, cy] = [Math.floor(at[0]) + 0.5, Math.floor(at[1]) + 0.5]
    const inner = Math.min(wide, high) * 0.27
    // In each quarter, one line from each of its two points to the corner between them.
    const inside = (x: number, y: number) => x <= inner ? y <= high - (high - inner) * x / inner : y <= inner && x <= wide - (wide - inner) * y / inner
    for (let y = Math.max(0, Math.floor(cy - high)); y <= Math.min(height - 1, Math.ceil(cy + high)); y += 1) for (let x = Math.max(0, Math.floor(cx - wide)); x <= Math.min(width - 1, Math.ceil(cx + wide)); x += 1) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy]
      const n = y * width + x
      if (at[2] + over <= near[n] || !inside(Math.abs(dx), Math.abs(dy))) continue
      near[n] = Math.max(near[n], at[2])
      this.stuff[n] = stuff
      this.part[n] = part
      const steep = Math.abs(dy) * wide > Math.abs(dx) * high
      this.sun[n] = Math.abs(dx) + Math.abs(dy) < inner * 0.9 ? 1 : steep ? (dx <= 0 ? 0.62 : 0.3) : dy <= 0 ? 0.62 : 0.3
      this.shine[n] = 0
    }
  }

  /** Puts all of it into flat colors, with a line wherever one part passes in front of something else: two
   * pixels wide around the parts below `bold`. Whatever is a part up to `trunk` is lost in the dark from row
   * `fade` on, bit by bit. */
  ink(data: Uint32Array, stuffs: readonly (Stuff | null)[], shining: Color, { bold = 0, fade = Infinity, fades = 1, trunk = 255 }: { bold?: number; fade?: number; fades?: number; trunk?: number } = {}): void {
    const { width, height, near, part, stuff, sun, shine } = this
    const [prevL, prevT, prevR, prevB] = this.inked
    if (prevR >= prevL && prevB >= prevT) {
      for (let y = prevT; y <= prevB; y += 1) data.fill(CLEAR, y * width + prevL, y * width + prevR + 1)
    } else {
      data.fill(CLEAR)
    }
    const [left, top, right, bottom] = this.box
    if (right < left || bottom < top) { this.inked = [Infinity, Infinity, -1, -1]; return }
    const x0 = Math.max(0, left - 2), end = Math.min(width - 1, right + 2)
    const y0 = Math.max(0, top - 2), y1 = Math.min(height - 1, bottom + 2)
    this.inked = [x0, y0, end, y1]
    for (let y = y0; y <= y1; y += 1) {
      const row = y * width, above = y > 0, below = y < height - 1, fading = y > fade
      for (let x = x0, n = row + x0; x <= end; x += 1, n += 1) {
        const own = stuff[n], mine = part[n]
        // Whatever is far from everything is over with here: nothing is there, and nothing up to two pixels away.
        if (own === 0 && x > 1 && x < width - 2 && stuff[n - 1] === 0 && stuff[n + 1] === 0 && stuff[n - 2] === 0 && stuff[n + 2] === 0
          && (!above || stuff[n - width] === 0) && (!below || stuff[n + width] === 0) && (y < 2 || stuff[n - 2 * width] === 0) && (y > height - 3 || stuff[n + 2 * width] === 0)) continue
        const dots = BAYER[(y & 3) * 4 + (x & 3)], lost = fading && (y - fade) / fades + dots * 0.9 > 0.5
        if (lost && own !== 0 && mine <= trunk) continue
        // A line is drawn where the nearest of the four sides, one pixel away or two for what is bold, is nearer than this.
        let line = 0, most = own !== 0 ? near[n] + 1.4 : FAR
        for (let side = 0; side < 4; side += 1) {
          const step = side === 0 ? 1 : side === 1 ? -1 : side === 2 ? width : -width, room = side === 0 ? width - 1 - x : side === 1 ? x : side === 2 ? height - 1 - y : y
          if (room < 1) continue
          let m = n + step
          if (stuff[m] !== 0 && part[m] !== mine && near[m] > most && !(lost && part[m] <= trunk)) { most = near[m]; line = stuff[m] }
          if (room < 2) continue
          m += step
          if (part[m] < bold && stuff[m] !== 0 && part[m] !== mine && near[m] > most && !(lost && part[m] <= trunk)) { most = near[m]; line = stuff[m] }
        }
        if (line !== 0) { data[n] = stuffs[line]!.line; continue }
        const here = stuffs[own]
        if (!here) continue
        const { tones } = here
        if (here.flat) { data[n] = tones[0]; continue }
        const light = 0.16 + sun[n] * 0.9
        const step = Math.floor(light * tones.length + dots * 0.55)
        data[n] = shine[n] + dots * 0.1 > 0.9 && light < 0.6 ? shining : tones[Math.max(0, Math.min(tones.length - 1, step))]
      }
    }
  }
}

type Shape = (x: number, y: number, z: number) => number
/** How far a point is from the skin of an egg. */
export const egg = (x: number, y: number, z: number, at: Spot, size: Spot): number => {
  const a = (x - at[0]) / size[0], b = (y - at[1]) / size[1], c = (z - at[2]) / size[2]
  const near = Math.sqrt(a * a + b * b + c * c)
  const u = a / size[0], v = b / size[1], w = c / size[2]
  const slope = Math.sqrt(u * u + v * v + w * w)
  return slope < 1e-6 ? -Math.min(size[0], size[1], size[2]) : near * (near - 1) / slope
}
/** Two shapes in one, with no seam between them. */
export const join = (a: number, b: number, k: number): number => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h) }

/** The skin of a shape, as it is seen all around from a spot inside of it. */
export function skinOf(shape: Shape, from: Spot, columns: number, rows: number, reach: number): Skin {
  const count = (columns + 1) * (rows + 1)
  const [spots, facing] = [new Float32Array(count * 3), new Float32Array(count * 3)]
  const e = 0.01
  for (let row = 0; row <= rows; row += 1) for (let column = 0; column <= columns; column += 1) {
    const [down, turn] = [row / rows * Math.PI, column / columns * Math.PI * 2]
    const way: Spot = [Math.sin(down) * Math.cos(turn), Math.sin(down) * Math.sin(turn), Math.cos(down)]
    // From outside inward, so that what is found is the outermost skin.
    let far = reach
    for (let step = 0; step < 90; step += 1) { const away = shape(...plus(from, way, far)); if (away < 0.002) break; far -= Math.max(0.004, away * 0.7) }
    const at = plus(from, way, far)
    const here = shape(...at)
    const face = unit([shape(at[0] + e, at[1], at[2]) - here, shape(at[0], at[1] + e, at[2]) - here, shape(at[0], at[1], at[2] + e) - here])
    spots.set(at, (row * (columns + 1) + column) * 3)
    facing.set(face, (row * (columns + 1) + column) * 3)
  }
  return { spots, facing, corners: grid(rows, columns) }
}

/** A band that is swept along a line, and closed all around: at each spot of the line, how far it reaches
 * along `high` and along `thick`, which are at right angles to it. */
export function bandOf(line: readonly { at: Spot; high: Spot; thick: Spot }[], around = 14): Skin {
  const count = line.length * (around + 1)
  const [spots, facing] = [new Float32Array(count * 3), new Float32Array(count * 3)]
  line.forEach(({ at, high, thick }, row) => {
    const [h, t] = [long(high), long(thick)]
    for (let column = 0; column <= around; column += 1) {
      const turn = column / around * Math.PI * 2
      // Squarer than an egg, as jaws are.
      const [c, s] = [Math.cos(turn), Math.sin(turn)]
      const [u, v] = [Math.sign(c) * Math.abs(c) ** 0.72, Math.sign(s) * Math.abs(s) ** 0.72]
      spots.set(plus(plus(at, high, u), thick, v), (row * (around + 1) + column) * 3)
      facing.set(unit(plus(times(high, c / (h * h)), thick, s / (t * t))), (row * (around + 1) + column) * 3)
    }
  })
  return { spots, facing, corners: grid(line.length - 1, around) }
}

function grid(rows: number, columns: number): Uint16Array {
  const corners = new Uint16Array(rows * columns * 6)
  let n = 0
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const a = row * (columns + 1) + column, b = a + columns + 1
    for (const corner of [a, b, a + 1, a + 1, b, b + 1]) corners[n++] = corner
  }
  return corners
}
