import { hash2 } from '../../../domain/world/noise'
import { LETTERS } from './letters'
import { ACCENTS, CLEAR, RAMPS, color, mix, type Color, type Ramp } from './palette'
import { crop, disc, outline, put, sprite, stamp, type Sprite } from './pixels'

/** The beetles that come out of Babel brambles, seen from the side and on their way to the left. What nobody understood sticks to
 * their round shells. Each is put together from its parts for every picture of a step, so that its feet stay where it has set them. */

export type BeetleKind = 'walker' | 'runner' | 'twin' | 'gold' | 'king'
/** What it makes of things: how its lids, its pupils and its mouth are. */
export type Look = 'calm' | 'cross' | 'wide' | 'glad' | 'shut' | 'proud'

export interface Pose {
  /** How far through a step it is, from 0 to 1. */
  step: number
  look: Look
  /** Where it looks: ahead of it or back, and up or down, from -1 to 1. */
  gaze: readonly [number, number]
  /** How far its jaws are open, from 0 to 1, and how full its cheeks are. */
  bites: number
  cheeks: number
  /** How far its body goes down between its legs, and how far its head goes ahead and down, in pixels. */
  dips: number
  leans: number
  nods: number
  /** How far its feelers lie back, from -1, which is straight up, to 1. */
  feelers: number
  /** How far its wing cases are open, and how much it has eaten, from 0 to 1. */
  opens: number
  fat: number
  /** Its legs hang and kick. */
  hangs: boolean
  /** What was written on it is gone. */
  bare: boolean
}
export const STANDS: Pose = {
  step: 0, look: 'calm', gaze: [-1, 0], bites: 0, cheeks: 0, dips: 0, leans: 0, nods: 0, feelers: 0, opens: 0, fat: 0, hangs: false, bare: false,
}

/** What a kind looks like, in pixels: half as wide as its shell is, how high that is, how large its head is, how far its shell is
 * from the ground, how far it comes with one step of all its legs, and how far the front of its head is from the middle of its shell. */
export interface Build { half: number; high: number; head: number; up: number; stride: number; front: number }
const built = (half: number, high: number, head: number, up: number, stride: number): Build =>
  ({ half, high, head, up, stride, front: Math.round(half + head * 1.62) })
export const BUILDS: Record<BeetleKind, Build> = {
  walker: built(16, 19, 8.2, 7, 15), runner: built(14, 12, 6.8, 5, 20), twin: built(25, 18, 8.2, 7, 15), gold: built(16, 19, 8.2, 10, 17),
  king: built(38, 44, 16, 12, 22),
}

/** What a shell is painted in, and the rest of its beetle. */
export interface Coat { shell: Ramp; body: Ramp }
const tones = (list: string): Ramp => list.split(' ').map(tone => color(tone)) as unknown as Ramp
export const COATS: readonly Coat[] = [
  { shell: tones('2b1450 4f2f8a 7447b4 9a6bd6 c39cf0 ebd9ff'), body: tones('140d26 2a1c4a 44306c 624a90 8a6fb8 b79fdc') },
  { shell: tones('0c3340 13566a 1f8390 3bb0ae 78d8c4 c8f6e2'), body: tones('0b1a28 15303f 224d5a 356f78 57989a 8fc8bf') },
  { shell: tones('4a0f2c 861d3c c23545 e8604f fb9268 ffd0a0'), body: tones('1f0a1c 40162e 65263c 8d3d4b b8635e e09a83') },
  { shell: tones('16205a 27409a 3d6bcb 5f97e6 97c5f6 d9eefc'), body: tones('0e1030 1e2352 323b74 4c5a99 7386bf a8b9e4') },
  { shell: tones('12402c 1f6a3a 3a964a 68be5c a6df7c e2f7b0'), body: tones('0c1f1e 183a31 285643 407957 69a36f a2cf93') },
  { shell: tones('5a1f22 97401f cf6d23 f29b38 fcc869 fff0b4'), body: tones('241019 48202a 703531 9a503b c67f53 edb880') },
  { shell: tones('561745 90286a c54690 e573ab f7a9c6 ffe0ea'), body: tones('220c22 451b3d 6c2d56 964871 c27394 e8abc0') },
]
const GOLD: Coat = { shell: tones('6a3214 a8641a dc9a26 f8c93f ffe981 fffbe0'), body: tones('2b1620 5a2f22 8a552a b98134 e2b04c fbe092') }
export const KINGS: Coat = { shell: tones('240a30 4c1450 7d1f5f b83262 e25a6c ffb09a'), body: tones('150a22 2b1638 45264f 65406b 8d668c bf9ab4') }
export const coatOf = (kind: BeetleKind, seed: number): Coat => kind === 'gold' ? GOLD : kind === 'king' ? KINGS : COATS[seed % COATS.length]
/** What is written on them shines a little in the dark. */
export const INKS: readonly Color[] = ['fff3c4', 'ffe07a', 'b9f7dc', 'c4e6ff', 'ffd0e2', 'ffd9a6'].map(tone => color(tone))
export const EYES_WHITE = ACCENTS.white
export const BLACK = RAMPS.black[0]

/** The light comes from the upper left, as everywhere in the world. */
const LIGHT = [-0.52, -0.7, 0.49] as const
export const lightOn = (nx: number, ny: number): number => nx * LIGHT[0] + ny * LIGHT[1] + Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * LIGHT[2]

/** A large shell goes from one tone to the next in dots. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** How high the back of a shell is at a place from its front, -1, to its end, 1. */
export const dome = (far: number): number => Math.abs(far) >= 1 ? 0 : (1 - Math.abs(far) ** 2.25) ** 0.58 * (1 - far * 0.09)

export interface Written { rows: readonly string[]; /** Its middle, along the shell and up. */ x: number; y: number; tone: Color }
/** Letters that fit on a shell, side by side. */
const SHORT = LETTERS.filter(({ small }) => small.length <= 10 && small[0].length <= 9).map(({ small }) => small)
export function writing(seed: number, many: number, half: number, high: number): Written[] {
  return Array.from({ length: many }, (_, nth) => {
    const place = ((nth + 0.5) / many * 2 - 1) * 0.8, rows = SHORT[(seed * 5 + nth * 7) % SHORT.length]
    return { rows, x: place * half, y: dome(place) * high * 0.42 + (nth % 2 ? -0.5 : 1), tone: INKS[(seed + nth * 2) % INKS.length] }
  })
}

/** The case over its wings. `open` turns it up around the place where it is joined, behind the head, or around its own middle if it is
 * `loose`. */
export function shell(
  art: Sprite, cx: number, floor: number, half: number, high: number, ramp: Ramp, letters: readonly Written[], open = 0, loose = false
): void {
  const [c, s] = [Math.cos(open * 0.95), Math.sin(open * 0.95)]
  const [px, py] = loose ? [0, -high * 0.45] : [-half * 0.78, -high * 0.5], reach = Math.max(half, high) * (open !== 0 ? 1.7 : 1.1)
  const [top, low] = [Math.floor(floor - high - (open !== 0 ? half : 2)), floor + (loose ? half : 0)]
  for (let y = top; y <= low; y += 1) for (let x = Math.floor(cx - reach); x <= cx + reach; x += 1) {
    const [ox, oy] = [x + 0.5 - cx - px, y + 0.5 - floor - py], ux = ox * c - oy * s + px, up = -(ox * s + oy * c + py)
    const far = ux / half
    if (Math.abs(far) >= 1 || up < 0 || up > dome(far) * high) continue
    // As round as an egg, but flat where it ends.
    const [nx, ny] = [far * 0.94, -up / high * 0.94]
    const light = lightOn(nx * c + ny * s, ny * c - nx * s) + (half > 30 ? (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.22 : 0)
    const seam = dome(far * 1.05) * high * 0.8 + 0.4
    let tone = ramp[light > 0.93 ? 4 : light > 0.56 ? 3 : light > 0.12 ? 2 : 1]
    // Its other half looks over from behind the seam.
    if (up > seam + 0.55 && Math.abs(far) < 0.94) tone = ramp[light > 0.5 ? 4 : 3]
    else if (Math.abs(up - seam) <= 0.55 && Math.abs(far) < 0.9) tone = ramp[1]
    if (up < 1) tone = ramp[2]
    else if (up < 2) tone = ramp[light > 0.2 ? 5 : 4]
    put(art, x, y, tone)
    for (const { rows, x: middle, y: high2, tone: ink } of letters) {
      const [column, row] = [Math.floor(ux - middle + rows[0].length / 2), Math.floor(high2 + rows.length / 2 - up)]
      if (up < 2.2 || up > seam - 0.8 || Math.abs(far) > 0.93) continue
      if (rows[row]?.[column] === '#') put(art, x, y, light < 0.1 ? mix(ink, ramp[2], 0.3) : ink)
      else if (rows[row - 1]?.[column - 1] === '#') put(art, x, y, ramp[1])
    }
  }
  // The light runs along its back in one stroke and a dot.
  if (open !== 0) return
  for (const [from, to] of [[-0.66, -0.3], [-0.2, -0.13]] as const) for (let far = from; far < to; far += 0.4 / half) {
    put(art, Math.floor(cx + far * half), Math.floor(floor - dome(far) * high * 0.7), ramp[5])
  }
}

/** A line with joints, thick in one part and thin in the next, light along its upper left side. */
export function limb(art: Sprite, points: readonly (readonly [number, number])[], thick: readonly number[], light: Color, dark: Color): void {
  for (let nth = 1; nth < points.length; nth += 1) {
    const [[ax, ay], [bx, by]] = [points[nth - 1], points[nth]]
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))), wide = thick[nth - 1]
    for (let part = 0; part <= steps; part += 1) {
      const [x, y] = [Math.round(ax + (bx - ax) * part / steps), Math.round(ay + (by - ay) * part / steps)], flat = Math.abs(bx - ax) > Math.abs(by - ay)
      for (let side = 0; side < wide; side += 1) put(art, x + (flat ? 0 : side), y + (flat ? side : 0), side === 0 ? light : dark)
    }
  }
}
/** For so much of its step a foot is on the ground. */
const LIES = 0.62
/** Where a foot is within its step: it stays where it is while the body goes on, and is lifted to the front for the rest. */
export function footAt(step: number, stride: number): { x: number; y: number } {
  const t = ((step % 1) + 1) % 1
  if (t < LIES) return { x: (t / LIES - 0.5) * stride * LIES, y: 0 }
  const s = (t - LIES) / (1 - LIES)
  return { x: (0.5 - s * s * (3 - 2 * s)) * stride * LIES, y: Math.sin(s * Math.PI) }
}

/** An eye by its middle. `inner` is the side that is nearer to the other one, where a brow comes down that is cross. */
export function eye(
  art: Sprite, x: number, y: number, wide: number, high: number, look: Look, gaze: readonly [number, number], inner: -1 | 1, lid: Color,
  edge: Color
): void {
  const [left, top] = [Math.round(x - wide / 2), Math.round(y - high / 2)]
  const inside = (a: number, b: number) => ((a + 0.5 - wide / 2) / (wide / 2)) ** 2 + ((b + 0.5 - high / 2) / (high / 2)) ** 2 <= 1.06
  if (look === 'glad' || look === 'shut') {
    // Closed, up for joy and down for a blink.
    for (let a = 0; a < wide; a += 1) {
      const bow = Math.round((1 - ((a + 0.5 - wide / 2) / (wide / 2)) ** 2) * high * 0.3)
      put(art, left + a, Math.round(y) + (look === 'glad' ? -bow : bow) + (look === 'glad' ? 1 : -1), edge)
      if (wide > 9) put(art, left + a, Math.round(y) + (look === 'glad' ? 1 - bow : bow), edge)
    }
    return
  }
  const beside = (a: number, b: number) => inside(a + 1, b) || inside(a - 1, b) || inside(a, b + 1) || inside(a, b - 1)
  for (let b = -1; b <= high; b += 1) for (let a = -1; a <= wide; a += 1) if (!inside(a, b) && beside(a, b)) put(art, left + a, top + b, edge)
  const small = look === 'wide', pw = Math.max(2, Math.round(wide * (small ? 0.34 : 0.46))), ph = Math.max(2, Math.round(high * (small ? 0.34 : 0.52)))
  const px = Math.round((wide - pw) / 2 + gaze[0] * (wide - pw) * 0.32)
  const py = Math.round((high - ph) / 2 + gaze[1] * (high - ph) * 0.4 + (look === 'proud' ? 1 : 0))
  for (let b = 0; b < high; b += 1) for (let a = 0; a < wide; a += 1) {
    if (!inside(a, b)) continue
    const share = (a + 0.5) / wide
    const brow = look === 'cross' ? high * (0.16 + (inner < 0 ? 1 - share : share) * 0.34) : look === 'proud' ? high * 0.46 : look === 'calm' ? high * 0.14 : -1
    const pupil = a >= px && a < px + pw && b >= py && b < py + ph && !((a === px || a === px + pw - 1) && (b === py || b === py + ph - 1) && pw > 3)
    const glint = a === px + Math.floor(pw / 4) && b === py + Math.floor(ph / 4) && ph > 2
    const ball = pupil ? (glint ? EYES_WHITE : BLACK) : b > high * 0.8 ? RAMPS.white[3] : EYES_WHITE
    put(art, left + a, top + b, b < brow - 1 ? lid : b < brow ? edge : ball)
  }
}

/** A piece of one, and where in its picture it is held: the middle of a shell on the ground, or the middle of a head. */
export interface Part { art: Sprite; x: number; y: number }
/** Without the empty edges of its picture, which would only be gone over again and again. */
export function trimmed<T extends Part>(part: T): T {
  const { art: { width, height, data }, x, y } = part
  let [left, top, right, low] = [width, height, -1, -1]
  for (let n = 0; n < data.length; n += 1) if (data[n] !== CLEAR) {
    const [a, b] = [n % width, Math.floor(n / width)]
    if (a < left) left = a
    if (a > right) right = a
    if (b < top) top = b
    low = b
  }
  return right < 0 ? part : { ...part, art: crop(part.art, left, top, right - left + 1, low - top + 1), x: x - left, y: y - top }
}
/** Draws one piece after the other, each with an edge around it, and puts them over one another. */
export function layered(art: Sprite, edge: Color): (draw: (into: Sprite) => void, own?: Color) => void {
  return (draw, own = edge) => { const part = sprite(art.width, art.height); draw(part); outline(part, own); stamp(art, part, 0, 0) }
}

/** How far the lower edge of its shell is from the ground: its body goes up and down with every step. */
const floorOf = (kind: BeetleKind, { step, dips, hangs }: Pose): number => Math.round(
  -BUILDS[kind].up + dips - (hangs ? 0 : Math.abs(Math.sin(step * Math.PI * 2)) * (kind === 'king' ? 2.2 : kind === 'gold' ? 2.4 : 1.2))
)
/** Where the middle of its head is, from the middle of its shell on the ground. */
export function neckOf(kind: BeetleKind, pose: Pose): { x: number; y: number } {
  const { half, head } = BUILDS[kind], [out, high] = kind === 'king' ? [0.52, 1.02] : [0.6, 0.86]
  return {
    x: Math.round(-half - head * out - pose.leans),
    y: Math.round(floorOf(kind, pose) - head * high + Math.sin(pose.step * Math.PI * 4 - 0.9) * 0.8 + pose.nods - (kind === 'gold' ? 3 : 0)),
  }
}

/** What there is to draw the body of one with, whatever kind it is. */
export interface Trunk { art: Sprite; cx: number; ground: number; floor: number; layer: ReturnType<typeof layered> }
export function trunkOf(kind: BeetleKind, pose: Pose, edge: Color): Trunk {
  const { half, high, up } = BUILDS[kind], room = pose.opens > 0 ? half * 0.6 : 0
  const art = sprite(half * 2 + 30, Math.ceil(high * 1.1 + up + 12 + room)), ground = art.height - 5
  return { art, cx: half + 14, ground, floor: ground + floorOf(kind, pose), layer: layered(art, edge) }
}
/** Its legs, those of the far side or those of the near one. `foot` draws what it stands on, and `thick` says how thick a leg is. */
export function legsOf(
  { art, cx, ground, floor }: Trunk, kind: BeetleKind, pose: Pose, far: boolean, tones: Ramp, thick: number,
  foot: (into: Sprite, x: number, y: number, far: boolean) => void
): Sprite {
  const { half, up, stride } = BUILDS[kind], into = sprite(art.width, art.height), k = kind === 'king' ? 1.6 : 1
  for (const nth of [2, 1, 0]) {
    const turn = pose.step + ((nth + (far ? 1 : 0)) % 2) * 0.5, at = footAt(turn, stride)
    const out = [-1, -0.15, far ? 0.6 : 0.9][nth], kicks = turn * Math.PI * 2 + nth
    const from = [cx + [-0.66, -0.04, 0.56][nth] * half + (far ? [4, 4, 1][nth] * k : 0), floor - (far ? 1 : 0)] as const
    const high = (kind === 'gold' ? 6 : 3.6) * k
    const to = pose.hangs ? [from[0] + out * 3 * k + Math.sin(kicks) * 5 * k, floor + up + 1 + Math.cos(kicks) * 2.4] as const
      : [from[0] + out * 4.4 * k + at.x, ground - (k > 1 ? 2 : 0) - (far ? 2 : 0) * k - at.y * high] as const
    const knee = [(from[0] + to[0]) / 2 + out * 3.2 * k, Math.min(from[1] - 1.6, to[1] - 4 * k) - (pose.hangs ? -2 : at.y * 1.6)] as const
    limb(into, [from, knee, to], [thick, thick], tones[far ? 2 : 4], tones[far ? 1 : 3])
    foot(into, Math.round(to[0]), Math.round(to[1]), far)
  }
  return into
}
/** What is under its shell, in rings, and how far down that hangs. */
export function belly(into: Sprite, { cx, ground, floor }: Trunk, half: number, deep: number, tones: Ramp, ring: number): void {
  for (let y = floor - 3; y <= Math.min(ground, floor + deep + 1); y += 1) for (let x = Math.floor(cx - half); x <= cx + half; x += 1) {
    const [a, b] = [(x + 0.5 - cx) / (half * 0.94), Math.max(0, (y + 0.5 - floor) / (deep + 0.8))]
    if (a * a + b * b <= 1) put(into, x, y, tones[(x - cx + 90) % ring === 0 ? 1 : b > 0.6 ? 2 : 3])
  }
}
/** What is seen of it once its wing cases are open. */
export function inside(into: Sprite, { cx, floor }: Trunk, half: number, high: number, tones: Ramp): void {
  disc(into, cx + 1, floor - high * 0.24, half * 0.82, high * 0.24, tones[2]); disc(into, cx, floor - high * 0.3, half * 0.62, high * 0.14, tones[4])
}
/** A head as round as a ball, with cheeks. */
export function skullOf(into: Sprite, hx: number, hy: number, head: number, round: number, tones: Ramp): void {
  for (let y = Math.floor(hy - head - 1); y <= hy + head + 3; y += 1) for (let x = Math.floor(hx - head * 1.3); x <= hx + head * 1.3; x += 1) {
    const [a, b] = [(x + 0.5 - hx) / (head * 1.03), (y + 0.5 - hy) / (head * 0.95)]
    const [p, q] = [(x + 0.5 - hx + head * 0.12) / (head * 0.92 * round), (y + 0.5 - hy - head * 0.38) / (head * 0.63 * round)]
    const whole = a * a + b * b <= 1
    if (!whole && p * p + q * q > 1) continue
    const light = whole ? lightOn(a, b) : lightOn(p, q)
    put(into, x, y, tones[light > 0.82 ? 5 : light > 0.46 ? 4 : light > -0.05 ? 3 : 2])
  }
}

/** Its shell, its legs, and what is under it. */
export function bodyOf(kind: BeetleKind, seed: number, pose: Pose): Part {
  const { half, high, up } = BUILDS[kind], { shell: paint, body } = coatOf(kind, seed), trunk = trunkOf(kind, pose, body[0])
  const { art, cx, ground, floor, layer } = trunk
  const legs = (far: boolean) => {
    const into = legsOf(trunk, kind, pose, far, body, 2, (part, x, y) => { put(part, x - 1, y, body[far ? 1 : 3]); if (!far) put(part, x - 2, y, body[2]) })
    outline(into, body[0]); stamp(art, into, 0, 0)
  }
  legs(true)
  layer(part => belly(part, trunk, half * (1 + pose.fat * 0.04), 2.6 + pose.fat * (up - 1.5), body, 5))
  if (pose.opens > 0) layer(part => inside(part, trunk, half, high, body))
  // A shield behind its head joins the two.
  layer(part => {
    for (let y = floor - Math.round(high * 0.86); y <= floor; y += 1) for (let x = Math.floor(cx - half - 5); x <= cx - half * 0.3; x += 1) {
      const [a, b] = [(x + 0.5 - cx + half * 0.56) / (half * 0.56), (y + 0.5 - floor) / (high * 0.8)]
      if (a * a + b * b <= 1) put(part, x, y, body[lightOn(a, b) > 0.6 ? 4 : lightOn(a, b) > 0.15 ? 3 : 2])
    }
  })
  const full = high * (1 + pose.fat * 0.08), letters = pose.bare ? [] : writing(seed, kind === 'twin' ? 4 : kind === 'runner' ? 2 : 3, half, full)
  layer(part => shell(part, cx, floor, half, full, paint, letters, pose.opens), paint[0])
  legs(false)
  return trimmed({ art, x: cx, y: ground })
}

/** One of its wing cases, as it flies off: turned by so much, and with its middle in the middle of the picture. */
export function caseOf(kind: BeetleKind, seed: number, turn: number): Part {
  const { half, high } = BUILDS[kind], { shell: paint } = coatOf(kind, seed), wide = Math.ceil(half * 1.15 + 3), art = sprite(wide * 2, wide * 2)
  layered(art, paint[0])(part => shell(part, wide, wide + high * 0.45, half, high, paint, [], turn / 0.95 || 0.001, true))
  return { art, x: wide, y: wide }
}
/** What some of them have on their head: a horn, or a pair of tongs. */
const HORNS = ['none', 'horn', 'none', 'tongs', 'none'] as const
/** The corners of its mouth, for each thing that it can make of all this. */
const MOUTHS: Record<Look, readonly (readonly [number, number])[]> = {
  calm: [[0, 0], [1, 0], [2, 0], [3, 0], [4, -1]], cross: [[0, 1], [1, 0], [2, 0], [3, 0], [4, 1]], wide: [[1, 0], [2, 0], [1, 1], [2, 1]],
  glad: [[0, -1], [1, 0], [2, 0], [3, 0], [4, 0], [5, -1]], shut: [[0, 0], [1, 0], [2, 0], [3, 0]],
  proud: [[0, -1], [1, 0], [2, 0], [3, 0], [4, 0], [5, -1]],
}
/** Its head, with whatever its face says. */
export function headOf(kind: BeetleKind, seed: number, pose: Pose): Part {
  const { head } = BUILDS[kind], { shell: paint, body } = coatOf(kind, seed)
  const art = sprite(Math.ceil(head * 3.4 + 8), Math.ceil(head * 3.5 + 8)), layer = layered(art, body[0])
  const [hx, hy] = [Math.round(head * 2 + 3), Math.round(head * 2.3 + 2)]
  const feeler = (far: boolean) => layer(part => {
    let [x, y, turn] = [hx - head * (far ? 0.42 : 0.02), hy - head * 0.8, -Math.PI / 2 - 0.18 + pose.feelers * 0.95 + (far ? -0.2 : 0)]
    for (let nth = 0; nth < Math.round(head * 1.35); nth += 1) {
      put(part, Math.round(x), Math.round(y), body[far ? 3 : 4]); x += Math.cos(turn); y += Math.sin(turn); turn -= 0.02 + nth * 0.016
    }
    disc(part, Math.round(x), Math.round(y), 1.2, 1.2, paint[far ? 3 : 4])
  })
  feeler(true)
  const horn = kind === 'walker' || kind === 'twin' ? HORNS[Math.floor(hash2(seed, 4, 4) * HORNS.length)] : 'none', jaw = Math.round(pose.bites * 3)
  if (horn === 'horn') {
    layer(part => {
      for (let nth = 0; nth < 8; nth += 1) for (let a = 0; a < 3 - nth * 0.3; a += 1) {
        put(part, Math.round(hx - head * 0.75 - nth * 0.55 + a), Math.round(hy - head * 0.45 - nth * 0.9 - nth * nth * 0.04), body[a < 1 ? 5 : 4])
      }
    })
  }
  layer(part => {
    if (jaw > 0) for (let y = 0; y <= jaw + 1; y += 1) for (let x = 0; x < 7; x += 1) {
      put(part, Math.round(hx - head * 0.86) + x, Math.round(hy + head * 0.5) + y, body[2])
    }
    skullOf(part, hx, hy, head, 1 + pose.cheeks * 0.12, body)
  })
  if (horn === 'tongs' || kind === 'runner') {
    layer(part => {
      const [x, y] = [Math.round(hx - head), Math.round(hy + head * 0.55)]
      for (const [a, b, tone] of [[0, 0, 4], [-1, 0, 4], [-2, -1, 5], [-3, -2, 5], [-3, -3, 5], [-2, -4, 4]] as const) put(part, x + a, y + b, body[tone])
    })
  }
  feeler(false)
  const [mx, my] = [Math.round(hx - head * 0.82), Math.round(hy + head * 0.46)]
  if (jaw === 0) for (const [x, y] of MOUTHS[pose.look]) put(art, mx + x, my + y, body[0])
  else for (let y = 0; y < jaw + 1; y += 1) for (let x = y === 0 || y === jaw ? 1 : 0; x < 6; x += 1) {
    put(art, mx + x, my + y, y === jaw ? RAMPS.red[3] : RAMPS.red[0])
  }
  if (pose.cheeks > 0 || pose.look === 'glad') for (let x = 0; x < 3; x += 1) {
    put(art, Math.round(hx + head * 0.2) + x, Math.round(hy + head * 0.4), RAMPS.pink[3])
  }
  const [wide, tall] = pose.look === 'wide' ? [head * 0.98, head * 1.12] : [head * 0.86, head * 0.98]
  eye(art, hx - head * 0.68, hy - head * 0.32, Math.max(3, Math.round(wide * 0.52)), Math.round(tall * 0.92), pose.look, pose.gaze, 1, body[2], body[0])
  eye(art, hx + head * 0.12, hy - head * 0.32, Math.round(wide), Math.round(tall), pose.look, pose.gaze, -1, body[2], body[0])
  return trimmed({ art, x: hx, y: hy })
}

/** Both of them in one picture, by the middle of its shell on the ground. */
export function whole(body: Part, head: Part, neck: { x: number; y: number }): Part {
  const [left, top] = [Math.min(-body.x, neck.x - head.x), Math.min(-body.y, neck.y - head.y)]
  const right = Math.max(body.art.width - body.x, neck.x - head.x + head.art.width)
  const low = Math.max(body.art.height - body.y, neck.y - head.y + head.art.height)
  const art = sprite(right - left, low - top)
  stamp(art, body.art, -body.x - left, -body.y - top); stamp(art, head.art, neck.x - head.x - left, neck.y - head.y - top)
  return { art, x: -left, y: -top }
}
export const beetle = (kind: BeetleKind, seed: number, pose: Pose): Part => whole(bodyOf(kind, seed, pose), headOf(kind, seed, pose), neckOf(kind, pose))
