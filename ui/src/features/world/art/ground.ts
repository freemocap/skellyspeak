import { fractal2, hash2, noise2 } from '../../../domain/world/noise'
import { TILE, groundAt, type Ground, type TownMap } from '../../../domain/world/town'
import type { RegionLook } from '../../../generated/contracts'
import { ACCENTS, RAMPS, mix, type Color, type Ramp } from './palette'
import { shade, sprite, type Sprite } from './pixels'

export const WATER_FRAMES = 4
/** How many more rows of the sea are painted below a harbor. Its pier has ended there, so the last of them can go on and on. */
export const OPEN_SEA = 96
/** Rows painted between pauses: a few milliseconds' work. */
const ROWS = 12
/** Height in pixels of the drop between the two terraces of a hillside. */
const DROP = 30

/** How strongly a kind of ground is felt at a pixel, from 0 to 1. Blending the
 * tile grid before cutting it at a wavering threshold turns square tiles into
 * soft, hand-drawn shorelines and verges. */
function feather(map: TownMap, kinds: readonly Ground[]): (x: number, y: number) => number {
  const { width, height } = map
  const mask = Uint8Array.from(map.ground, ground => kinds.includes(ground) ? 1 : 0)
  const tile = (x: number, y: number) => mask[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (px, py) => {
    const u = px / TILE - 0.5
    const v = py / TILE - 0.5
    const x = Math.floor(u)
    const y = Math.floor(v)
    const a = tile(x, y); const b = tile(x + 1, y); const c = tile(x, y + 1); const d = tile(x + 1, y + 1)
    if (a === b && b === c && c === d) return a
    const tx = ease(u - x)
    const ty = ease(v - y)
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
  }
}

/** Where paving meets planks: 1 at the seam, fading out a tile away. Banks and paths
 * wander, but somebody built this join, and nothing shows through it. */
function seams(map: TownMap, width: number, height: number): Float32Array {
  const near = new Float32Array(width * height)
  map.ground.forEach((ground, tile) => {
    if (ground !== 'path') return
    const [column, row] = [tile % map.width, Math.floor(tile / map.width)]
    const planks = (dx: number, dy: number) => groundAt(map, column + dx, row + dy) === 'dock'
    const [above, below, before, after] = [planks(0, -1), planks(0, 1), planks(-1, 0), planks(1, 0)]
    if (!above && !below && !before && !after) return
    for (let y = 0; y < TILE; y += 1) for (let x = 0; x < TILE; x += 1) near[(row * TILE + y) * width + column * TILE + x] =
      Math.max(above ? TILE - y : 0, below ? y + 1 : 0, before ? TILE - x : 0, after ? x + 1 : 0) / TILE
  })
  return near
}

function turf(ramp: Ramp, seed: number): (x: number, y: number) => Color {
  const soft = [mix(ramp[3], ramp[2], 0.34), mix(ramp[3], ramp[2], 0.12), ramp[3], mix(ramp[3], ramp[4], 0.3), mix(ramp[3], ramp[4], 0.58)]
  return (x, y) => {
    const broad = fractal2(x / 46, y / 38, seed + 60, 3) + (((x ^ y) & 1) - 0.5) * 0.014
    const base = soft[broad < 0.38 ? 0 : broad < 0.45 ? 1 : broad < 0.56 ? 2 : broad < 0.64 ? 3 : 4]
    // Little tufts, one to a cell, in a third of the cells.
    const cx = Math.floor(x / 7)
    const cy = Math.floor(y / 6)
    const pick = hash2(cx, cy, seed + 61)
    if (pick > 0.34) return base
    const ox = x - cx * 7 - 1 - Math.floor(pick * 9)
    const oy = y - cy * 6
    if (oy === 4 && ox >= 0 && ox <= 2) return mix(ramp[3], ramp[2], 0.72)
    if (oy === 3 && (ox === 0 || ox === 2)) return mix(ramp[3], ramp[2], 0.5)
    if (oy === 2 && ox === 1 && pick < 0.12) return ramp[4]
    return base
  }
}

/** Irregular stones: each pixel belongs to its nearest jittered centre. */
function stones(ramp: Ramp, size: number, seed: number): (x: number, y: number) => Color {
  const tall = size * 0.78
  return (x, y) => {
    const gx = Math.floor(x / size)
    const gy = Math.floor(y / tall)
    let near = Infinity
    let next = Infinity
    let owner = 0
    let ox = 0
    let oy = 0
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const cx = (gx + dx + 0.5 + (hash2(gx + dx, gy + dy, seed) - 0.5) * 0.62) * size
      const cy = (gy + dy + 0.5 + (hash2(gx + dx, gy + dy, seed + 1) - 0.5) * 0.62) * tall
      const away = Math.hypot(x - cx, (y - cy) * 1.24)
      if (away < near) { next = near; near = away; owner = hash2(gx + dx, gy + dy, seed + 2); ox = x - cx; oy = y - cy } else if (away < next) next = away
    }
    if (next - near < 1.15) return ramp[1]
    if (next - near < 2.1 && oy > 0) return ramp[2]
    return shade(ramp, 0.44 + owner * 0.26 - (ox + oy) * 0.03)
  }
}

const bricks = (ramp: Ramp, seed: number) => (x: number, y: number): Color => {
  const course = Math.floor(y / 5)
  const along = x + (course % 2) * 5
  if (y - course * 5 === 4 || ((along % 10) + 10) % 10 === 9) return ramp[1]
  return shade(ramp, 0.44 + hash2(Math.floor(along / 10), course, seed) * 0.28 + (y - course * 5 === 0 ? 0.12 : 0))
}

const earth = (ramp: Ramp, seed: number) => (x: number, y: number): Color => {
  const wear = fractal2(x / 14, y / 9, seed + 3, 2)
  const grit = hash2(x, y, seed + 4)
  if (grit > 0.985) return ramp[5]
  if (grit < 0.02) return ramp[2]
  return wear > 0.6 ? mix(ramp[3], ramp[4], 0.7) : wear < 0.38 ? mix(ramp[3], ramp[2], 0.45) : ramp[3]
}

/** Paving laid in rings around the middle of the square. */
function rings(map: TownMap, ramp: Ramp, accent: Ramp, seed: number): (x: number, y: number) => Color {
  const cx = (map.plaza.x + 0.5) * TILE
  const cy = (map.plaza.y + 0.5) * TILE
  return (x, y) => {
    const dx = x - cx
    const dy = (y - cy) * 1.42
    const reach = Math.hypot(dx, dy)
    const ring = Math.floor(reach / 8)
    const inRing = reach - ring * 8
    const count = Math.max(6, ring * 6)
    const turn = ((Math.atan2(dy, dx) / (Math.PI * 2)) + 1 + ring * 0.37) * count
    const block = Math.floor(turn) % count
    const across = (turn - Math.floor(turn)) * ((Math.PI * 2 * reach) / count)
    if (inRing < 1.2 || across < 1.2) return ramp[1]
    const tone = 0.48 + hash2(block, ring, seed) * 0.24 + (inRing < 2.4 ? 0.1 : 0)
    return shade(ring % 4 === 3 ? accent : ramp, tone)
  }
}

export interface GroundArt {
  land: Sprite
  /** Water as it lies between waves; the lively parts are in `waves`. */
  waves: Sprite[]
}

/** Paints the ground a few rows at a time, so a caller can spread the work out. */
export function* paintingGround(map: TownMap, look: Pick<RegionLook, 'grass' | 'paving' | 'stone' | 'cliff'>, seed: number, snowy: boolean): Generator<void, GroundArt, void> {
  const width = map.width * TILE
  const height = map.height * TILE + (map.setting === 'harbor' ? OPEN_SEA : 0)
  const land = sprite(width, height)
  const waves = Array.from({ length: WATER_FRAMES }, () => sprite(width, height))
  const grass = RAMPS[snowy ? 'snow' : look.grass]
  const lawn = turf(grass, seed)
  const stone = RAMPS[look.stone]
  const sand = RAMPS.sand
  const water = RAMPS.water
  const paving = look.paving === 'cobble' ? stones(stone, 8, seed) : look.paving === 'flagstone' ? stones(stone, 14, seed) : look.paving === 'brick' ? bricks(stone, seed) : earth(stone, seed)
  const square = rings(map, look.paving === 'dirt' ? RAMPS.limestone : stone, look.paving === 'dirt' ? RAMPS.brick : RAMPS.limestone, seed)
  const beach = earth(sand, seed + 8)
  const bed = earth(RAMPS.dirt, seed + 9)
  const cliff = RAMPS[look.cliff]

  const wet = feather(map, ['water', 'dock'])
  const paved = feather(map, ['path', 'plaza', 'stairs'])
  // The square is laid out with a string and a peg: a true oval inside its tiles,
  // painted only when this map actually has a village plaza (never in wilderness or sights).
  const hasPlaza = map.ground.includes('plaza')
  const plaza = (x: number, y: number) =>
    hasPlaza ? 0.5 + (1 - Math.hypot((x - (map.plaza.x + 0.5) * TILE) / 95, (y - (map.plaza.y + 0.5) * TILE) / 65)) * 2.2 : 0
  const sandy = feather(map, ['sand', 'water', 'dock'])
  const bare = feather(map, ['lot'])
  const hasSand = map.ground.includes('sand')
  const kind = (x: number, y: number) => map.ground[Math.min(map.height - 1, Math.floor(y / TILE)) * map.width + Math.min(map.width - 1, Math.floor(x / TILE))]

  const waver = new Float32Array(width * height)
  for (let y = 0; y < height; y += 1) {
    if (y % ROWS === 0) yield
    for (let x = 0; x < width; x += 1) waver[y * width + x] = noise2(x / 5, y / 5, seed + 70) * 0.62 + noise2(x / 2, y / 2, seed + 71) * 0.38 - 0.5
  }

  // Natural edges are looked up a few pixels off, by an amount that drifts slowly,
  // so banks and tracks meander instead of following the grid.
  const bendX = new Float32Array(width * height)
  const bendY = new Float32Array(width * height)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (x === 0 && y % ROWS === 0) yield
    bendX[y * width + x] = x + (noise2(x / 21, y / 21, seed + 75) - 0.5) * 17
    bendY[y * width + x] = y + (noise2(x / 21, y / 21, seed + 76) - 0.5) * 17
  }
  const seam = seams(map, width, height)
  const wetness = (x: number, y: number) => {
    const index = y * width + x
    return Math.max(wet(bendX[index], bendY[index]), kind(x, y) === 'dock' ? 1 : 0) + waver[index] * 0.3 - seam[index] * 0.8
  }
  const track = (x: number, y: number) => {
    const index = y * width + x
    return Math.max(paved(bendX[index], bendY[index]), plaza(x, y)) + waver[index] * 0.34 + seam[index] * 0.8
  }
  const isWater = (x: number, y: number) => y >= 0 && wetness(x, y) > 0.5
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (x === 0 && y % ROWS === 0) yield
    const index = y * width + x
    const w = waver[index]
    const depth = wetness(x, y)
    let tone: Color
    if (depth > 0.5) {
      // The bank casts a lip along the north shore.
      let bank = 0
      while (bank < 6 && isWater(x, y - bank - 1)) bank += 1
      const deep = depth + (fractal2(x / 30, y / 16, seed + 72, 2) - 0.5) * 0.34
      tone = bank < 4 && y > 5 ? (hasSand ? sand[bank < 2 ? 2 : 1] : RAMPS.dirt[bank < 2 ? 2 : 1])
        : bank < 6 && y > 5 ? water[1]
          : deep < 0.72 ? water[4] : deep < 0.94 ? water[3] : deep < 1.06 ? mix(water[3], water[2], 0.55) : water[2]
      if ((bank >= 6 || y <= 5) && kind(x, y) !== 'dock') for (let frame = 0; frame < WATER_FRAMES; frame += 1) {
        const phase = frame / WATER_FRAMES
        const roll = noise2(x / 11 + Math.sin(phase * Math.PI * 2) * 0.5, y / 2.6 + phase * 1.6, seed + 73)
        const other = noise2(x / 9 - Math.cos(phase * Math.PI * 2) * 0.5, y / 2.2 - phase * 1.4, seed + 74)
        const lap = depth - 0.53 - Math.sin((phase + w) * Math.PI * 2) * 0.035
        if (lap > 0 && lap < 0.045) waves[frame].data[index] = ACCENTS.foam
        else if (roll > 0.8 && other > 0.5) waves[frame].data[index] = deep > 1 ? water[3] : water[5]
        else if (other > 0.84) waves[frame].data[index] = deep > 1 ? water[1] : water[3]
      }
    } else {
      tone = lawn(x, y)
      if (hasSand) {
        const shore = sandy(bendX[index], bendY[index]) + w * 0.42
        if (shore > 0.5) tone = depth > 0.36 ? sand[2] : beach(x, y)
        else if (shore > 0.44) tone = grass[2]
      }
      const cleared = bare(bendX[index], bendY[index]) + w * 0.9
      if (cleared > 0.62) tone = bed(x, y)
      else if (cleared > 0.52) tone = grass[2]
      const worn = track(x, y)
      const inSquare = plaza(x, y)
      if (inSquare > 0.5) tone = inSquare < 0.53 ? stone[1] : inSquare < 0.575 ? stone[4] : inSquare < 0.6 ? stone[2] : square(x, y)
      else if (worn > 0.5) {
        const above = y > 1 ? track(x, y - 2) : 1
        tone = above <= 0.5 ? mix(paving(x, y), RAMPS.dirt[0], 0.4) : worn < 0.56 && look.paving !== 'dirt' && w < 0.06 ? lawn(x, y) : paving(x, y)
      } else if (worn > 0.45) tone = grass[2]
      else if (worn > 0.42 && w > 0.02) tone = grass[4]
    }
    land.data[index] = tone
  }
  if (map.setting === 'hillside') raise(land, map, grass, cliff, seed)
  yield
  beds(land, kind, seed, snowy)
  boards(land, kind)
  return { land, waves }
}

/** Cut the slope: a grass lip, a rock face in strata, and shade along its foot. */
function raise(land: Sprite, map: TownMap, grass: Ramp, rock: Ramp, seed: number): void {
  const { width } = land
  // Steps are cut straight across, whatever the slope beside them does.
  const cut = map.ground.flatMap((ground, index) => ground === 'stairs' ? [Math.floor(index / map.width)] : [])
  const flight = { top: Math.min(...cut) * TILE - 2, tall: (Math.max(...cut) - Math.min(...cut) - 1) * TILE + DROP, stairs: true }
  for (let x = 0; x < width; x += 1) {
    const column = Math.floor(x / TILE)
    const slope = [] as { top: number; tall: number; stairs: boolean }[]
    for (let row = 0; row < map.height; row += 1) {
      const here = map.ground[row * map.width + column]
      const above = row > 0 ? map.ground[(row - 1) * map.width + column] : 'grass'
      const steep = (ground: Ground) => ground === 'cliff' || ground === 'stairs'
      if (!steep(here) || (row > 0 && steep(above))) continue
      if (here === 'stairs') { slope.push(flight); continue }
      // Smooth the tile steps of the edge into one flowing line.
      const edge = (at: number) => {
        for (let look = 0; look < map.height; look += 1) { const ground = map.ground[look * map.width + Math.max(0, Math.min(map.width - 1, at))]; if (look > 2 === row > 2 && steep(ground)) return look * TILE }
        return row * TILE
      }
      const t = (x / TILE - 0.5) - Math.floor(x / TILE - 0.5)
      const from = edge(Math.floor(x / TILE - 0.5))
      const to = edge(Math.floor(x / TILE - 0.5) + 1)
      const ease = t * t * (3 - 2 * t)
      slope.push({ top: Math.round(from + (to - from) * ease + (noise2(x / 9, 1, seed + 80) - 0.5) * 5), tall: DROP + (row <= 2 ? 4 : 0), stairs: false })
    }
    for (const { top, tall, stairs } of slope) {
      const lip = 3 + Math.round(noise2(x / 3, 2, seed + 81) * 4)
      for (let d = -2; d < tall + 7; d += 1) {
        const y = top + d
        if (y < 0 || y >= land.height) continue
        const index = y * width + x
        if (stairs) {
          const inset = (x % TILE) + (cut.some(row => map.ground[row * map.width + column - 1] === 'stairs') ? TILE : 0)
          if (d < 0) land.data[index] = rock[5]
          else if (d < tall + 2) {
            const step = d % 5
            land.data[index] = inset < 2 || inset > 29 ? rock[inset < 2 ? 4 : 1] : step === 0 ? rock[5] : step < 3 ? rock[4] : step === 3 ? rock[3] : rock[1]
          } else land.data[index] = mix(land.data[index], RAMPS.black[0], 0.2)
          continue
        }
        if (d < 0) land.data[index] = grass[d === -2 ? 4 : 5]
        else if (d < lip) land.data[index] = grass[d === lip - 1 ? 1 : 2]
        else if (d < tall) {
          const block = noise2(x / 7, d / 5, seed + 82) * 0.5 + noise2(x / 2.6, d / 3.4, seed + 83) * 0.3
          const strata = Math.abs(((d + Math.round(noise2(x / 13, 5, seed + 84) * 7)) % 9) - 4) < 1 ? -0.2 : 0
          const crack = hash2(Math.floor(x / 3 + d / 11), Math.floor(d / 8), seed + 85) > 0.84 ? -0.24 : 0
          land.data[index] = shade(rock, 0.3 + block * 0.72 + strata + crack - (d / tall) * 0.24 - (d < lip + 3 ? 0.22 : 0))
        } else land.data[index] = mix(land.data[index], RAMPS.black[0], d < tall + 3 ? 0.36 : 0.16)
      }
    }
  }
}

/** Raised beds: planks around dark furrowed soil. */
function beds(land: Sprite, kind: (x: number, y: number) => Ground, seed: number, snowy: boolean): void {
  const { width, height } = land
  const plank = RAMPS.wood
  const soil = RAMPS.dirt
  const tilled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && kind(x, y) === 'soil'
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const index = y * width + x
    if (!tilled(x, y)) {
      if (tilled(x, y - 2)) land.data[index] = mix(land.data[index], RAMPS.black[0], 0.34)
      continue
    }
    const edge = (dx: number, dy: number) => { let away = 0; while (away < 4 && tilled(x + dx * (away + 1), y + dy * (away + 1))) away += 1; return away }
    const [left, right, top, bottom] = [edge(-1, 0), edge(1, 0), edge(0, -1), edge(0, 1)]
    if (bottom < 3) land.data[index] = plank[bottom === 0 ? 0 : (x + (bottom === 1 ? 1 : 0)) % 17 === 0 ? 1 : bottom === 1 ? 2 : 4]
    else if (top < 2) land.data[index] = plank[top === 0 ? 5 : 3]
    else if (left < 2 || right < 2) land.data[index] = plank[left === 0 ? 5 : right === 0 ? 1 : 3]
    else {
      const clod = noise2(x / 1.7, y / 1.4, seed + 9)
      land.data[index] = y % 4 === 2 ? soil[0] : clod > 0.68 ? soil[2] : clod < 0.2 ? soil[0] : soil[1]
      if (snowy && noise2(x / 5, y / 3.4, seed + 10) > 0.42) land.data[index] = RAMPS.snow[y % 4 === 2 ? 2 : 4]
    }
  }
}

/** What a deck runs on into; beside anything else it has an edge. */
const WALKED: readonly Ground[] = ['dock', 'path', 'plaza', 'stairs']

/** Planked decks over water, with posts and a shadow on what is below. */
function boards(land: Sprite, kind: (x: number, y: number) => Ground): void {
  const { width, height } = land
  const wood = RAMPS.wood
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (kind(x, y) !== 'dock') {
      if (y > 0 && y % TILE < 5 && kind(x, y - TILE) === 'dock' && kind(x, y) === 'water') land.data[y * width + x] = y % TILE < 3 ? wood[y % TILE === 0 ? 2 : 1] : RAMPS.water[0]
      continue
    }
    const left = x === 0 || !WALKED.includes(kind(x - 1, y))
    const right = x === width - 1 || !WALKED.includes(kind(x + 1, y))
    const plank = Math.floor(y / 5)
    const inPlank = y - plank * 5
    const nail = (x % TILE === 3 || x % TILE === 12) && inPlank === 2
    const wear = (hash2(plank, Math.floor(x / 19), 3) - 0.5) * 0.24
    land.data[y * width + x] = left || right ? wood[left ? 5 : 1] : inPlank === 4 ? wood[1] : nail ? wood[1] : shade(wood, 0.7 + wear + (inPlank === 0 ? 0.14 : 0))
  }
}
