import { hash2, noise2, sequence } from '../../../domain/world/noise'
import type { WorldPlant } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp, type RampName } from './palette'
import { at, line, outline, put, shade, sprite, stamp, type Sprite } from './pixels'

/** Trees and plants, grown from a seed. Each kind is drawn by a rule rather than
 * a fixed picture, so a village never shows the same tree twice in a row. */
export type PlantKind = WorldPlant | 'flowers' | 'reeds'

/** One ball of a mass of leaves. */
export interface Lobe { x: number; y: number; r: number; z: number }

/** Light comes from the upper left everywhere in the world. */
const LIGHT = { x: -0.52, y: -0.7, z: 0.49 }

/** Paint a mass of leaves as overlapping lit balls, with a clumped texture and a
 * dark seam where one ball passes behind another. */
export function foliage(target: Sprite, lobes: readonly Lobe[], ramp: Ramp, seed: number, floor: number): void {
  for (let y = 0; y < target.height; y += 1) {
    for (let x = 0; x < target.width; x += 1) {
      let best = -Infinity
      let second = -Infinity
      let owner: Lobe | null = null
      for (const lobe of lobes) {
        const ragged = lobe.r + (noise2(x / 2.2, y / 2.2, seed) - 0.5) * 2.6
        const reach = ragged * ragged - (x - lobe.x) ** 2 - (y - lobe.y) ** 2
        if (reach < 0) continue
        const height = lobe.z + Math.sqrt(reach)
        if (height > best) { second = best; best = height; owner = lobe } else if (height > second) second = height
      }
      if (!owner) continue
      const nx = (x - owner.x) / owner.r
      const ny = (y - owner.y) / owner.r
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
      const facing = nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z
      const clump = noise2(x / 1.9, y / 1.5, seed + 9) - 0.5
      const seam = best - second < 1.1 ? 0.2 : 0
      const low = Math.max(0, (y - floor * 0.62) / floor) * 0.3
      put(target, x, y, shade(ramp, 0.42 + facing * 0.5 + clump * 0.42 - seam - low))
    }
  }
}

export function trunk(target: Sprite, cx: number, top: number, bottom: number, width: number, bark: Ramp): void {
  for (let y = top; y <= bottom; y += 1) {
    const flare = y > bottom - 3 ? y - (bottom - 3) : 0
    const half = width / 2 + flare * 0.7
    for (let x = Math.round(cx - half); x <= Math.round(cx + half - 1); x += 1) {
      const across = (x - (cx - half)) / (half * 2)
      const grain = hash2(x, Math.floor(y / 3), 5) > 0.72 ? 0.16 : 0
      put(target, x, y, shade(bark, 0.66 - across * 0.62 - grain - (y < top + 4 ? 0.22 : 0)))
    }
  }
}

/** Snow that has settled on whatever faces the sky. */
function settle(target: Sprite, seed: number): void {
  for (let x = 0; x < target.width; x += 1) {
    let depth = 0
    for (let y = 0; y < target.height; y += 1) {
      if (at(target, x, y) === CLEAR) { depth = 0; continue }
      depth += 1
      const drift = 3 + noise2(x / 3, y / 9, seed + 4) * 5
      if (depth <= drift) put(target, x, y, shade(RAMPS.snow, 0.98 - (depth / drift) * 0.5))
    }
  }
}

function leafy(ramp: Ramp, bark: Ramp, seed: number, size: number, snowy = false, fruit?: Color): Sprite {
  const random = sequence(seed)
  const width = Math.round(38 * size)
  const height = Math.round(46 * size)
  const tree = sprite(width + 4, height + 4)
  const crown = sprite(tree.width, tree.height)
  const cx = width / 2 + 2
  const cy = height * 0.38 + 2
  const main = width * 0.29
  trunk(tree, cx, Math.round(cy + main * 0.6), height + 1, Math.max(4, Math.round(5 * size)), bark)
  outline(tree, bark[0], bark[1])
  const lobes: Lobe[] = [{ x: cx, y: cy + 1, r: main, z: 4 }]
  const ring = 7
  for (let index = 0; index < ring; index += 1) {
    const angle = (index / ring) * Math.PI * 2 + random() * 0.5
    const reach = main * (0.72 + random() * 0.24)
    lobes.push({
      x: cx + Math.cos(angle) * reach,
      y: cy + Math.sin(angle) * reach * 0.76,
      r: main * (0.52 + random() * 0.2),
      z: Math.sin(angle) * 3 + random() * 2,
    })
  }
  foliage(crown, lobes, ramp, seed, height * 0.72)
  if (fruit !== undefined) {
    for (let index = 0; index < 16; index += 1) {
      const x = Math.round(cx + (random() - 0.5) * main * 2.7)
      const y = Math.round(cy + (random() - 0.35) * main * 1.9)
      if (at(crown, x, y) === CLEAR || at(crown, x, y + 2) === CLEAR || at(crown, x + 2, y) === CLEAR) continue
      put(crown, x, y, ACCENTS.windowHot)
      put(crown, x + 1, y, fruit)
      put(crown, x, y + 1, fruit)
      put(crown, x + 1, y + 1, fruit)
      put(crown, x + 1, y + 2, ramp[1])
    }
  }
  if (snowy) settle(crown, seed)
  outline(crown, ramp[0], ramp[1])
  stamp(tree, crown, 0, 0)
  return tree
}

/** A broadleaf in the cold months: forking limbs, each carrying its line of snow. */
function bare(bark: Ramp, seed: number, size: number): Sprite {
  const random = sequence(seed)
  const width = Math.round(42 * size)
  const height = Math.round(48 * size)
  const tree = sprite(width + 4, height + 4)
  const cx = width / 2 + 2
  const twigs = sprite(tree.width, tree.height)
  const limb = (target: Sprite, x: number, y: number, angle: number, length: number, thick: number) => {
    const steps = Math.ceil(length * 1.4)
    let [ex, ey] = [x, y]
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps
      const bend = Math.sin(t * Math.PI) * length * 0.08
      ex = x + Math.cos(angle) * length * t + bend
      ey = y - Math.sin(angle) * length * 0.84 * t
      for (let side = 0; side < thick; side += 1) put(target, Math.round(ex + side - thick / 2), Math.round(ey), bark[thick > 1 ? (side === 0 ? 4 : side === thick - 1 ? 2 : 3) : 2])
    }
    if (length < 5) return
    const spread = 0.42 + random() * 0.26
    const next = length * (0.62 + random() * 0.12)
    for (const side of [-1, 1]) limb(thick > 2 ? tree : twigs, ex, ey, angle + side * spread + (random() - 0.5) * 0.2, next * (0.86 + random() * 0.2), Math.max(1, thick - 1))
  }
  const fork = height * 0.6
  trunk(tree, cx, Math.round(fork), height + 1, Math.max(4, Math.round(5 * size)), bark)
  for (const [angle, reach] of [[0.62, 0.2], [2.52, 0.2], [1.24, 0.25], [1.92, 0.24]]) limb(tree, cx, fork + 1, angle + (random() - 0.5) * 0.16, height * reach, 3)
  outline(tree, bark[0], bark[1])
  stamp(twigs, tree, 0, 0)
  // Snow lies on whatever faces the sky, thickest near the forks.
  const result = sprite(tree.width, tree.height)
  stamp(result, twigs, 0, 0)
  for (let y = 1; y < height - 6; y += 1) for (let x = 0; x < tree.width; x += 1) {
    if (at(twigs, x, y) === CLEAR || at(twigs, x, y - 1) !== CLEAR) continue
    if (hash2(x >> 1, y, seed + 6) > 0.86) continue
    put(result, x, y, RAMPS.snow[5])
    if (at(twigs, x, y + 1) !== CLEAR && hash2(x, y, seed + 7) > 0.35) put(result, x, y + 1, RAMPS.snow[3])
  }
  return result
}

function pine(ramp: Ramp, seed: number, size: number, snowy: boolean): Sprite {
  const width = Math.round(30 * size)
  const height = Math.round(54 * size)
  const tree = sprite(width + 4, height + 4)
  const cx = Math.round(width / 2) + 2
  trunk(tree, cx, height - 8, height + 1, 5, RAMPS.wood)
  const tiers = 5
  for (let tier = tiers - 1; tier >= 0; tier -= 1) {
    const top = 2 + tier * (height - 14) * 0.17
    const base = top + (height - 14) * 0.36
    const spread = 4 + (tier + 1) * ((width / 2 - 3) / tiers)
    for (let y = Math.floor(top); y <= base + 2; y += 1) {
      const down = (y - top) / (base - top)
      for (let x = -Math.ceil(spread); x <= spread; x += 1) {
        const droop = Math.abs(x) * 0.16
        const jag = (hash2(x + 40, tier, seed) - 0.5) * 4
        if (Math.abs(x) > down * spread + 0.6 || y > base + jag - droop) continue
        const needles = noise2((x + 50) / 1.4, y / 2.2, seed + tier) - 0.5
        const light = 0.6 - (x / spread) * 0.34 - down * 0.4 + needles * 0.5
        // Each tier keeps snow on its outer shoulder, thinning towards the fringe.
        const shoulder = Math.abs(x) - (down * spread - 5)
        const capped = snowy && shoulder > needles * 4 && down < 0.86 + needles * 0.3
        put(tree, cx + x, y + 1, capped ? shade(RAMPS.snow, light + 0.42) : shade(ramp, light))
      }
    }
  }
  outline(tree, ramp[0], ramp[1])
  return tree
}

function cypress(seed: number, size: number, snowy: boolean): Sprite {
  const width = Math.round(14 * size)
  const height = Math.round(56 * size)
  const tree = sprite(width + 4, height + 4)
  const cx = width / 2 + 2
  trunk(tree, cx, height - 5, height + 1, 4, RAMPS.wood)
  for (let y = 2; y < height - 2; y += 1) {
    const along = (y - 2) / (height - 4)
    const half = (width / 2) * Math.sin(Math.min(1, along * 1.12 + 0.05) * Math.PI * 0.86) * (0.92 + noise2(y / 2, 3, seed) * 0.22)
    for (let x = Math.ceil(cx - half); x <= cx + half; x += 1) {
      const across = (x - cx) / (width / 2)
      const strand = noise2(x / 1.1, y / 4.5, seed + 3) - 0.5
      put(tree, x, y, shade(RAMPS.pine, 0.52 - across * 0.42 + strand * 0.62 - along * 0.12))
    }
  }
  if (snowy) settle(tree, seed)
  outline(tree, RAMPS.pine[0], RAMPS.pine[1])
  return tree
}

function birch(seed: number, size: number, ramp: Ramp): Sprite {
  const tree = leafy(ramp, RAMPS.white, seed, size)
  // The bark's dark dashes; only the trunk below the leaves is white.
  for (let y = Math.round(tree.height * 0.58); y < tree.height - 2; y += 1) {
    for (let x = 0; x < tree.width; x += 1) {
      const tone = at(tree, x, y)
      if ((RAMPS.white as readonly Color[]).includes(tone) && hash2(Math.floor(x / 3), y, seed) > 0.8) put(tree, x, y, RAMPS.grey[1])
    }
  }
  return tree
}

/** A curved trunk crowned with arching fronds. */
function palm(seed: number, size: number, leaves: Ramp, broad: boolean): Sprite {
  const random = sequence(seed)
  const width = Math.round(50 * size)
  const height = Math.round(58 * size)
  const tree = sprite(width, height)
  const lean = (random() - 0.5) * 12 * size
  const base = { x: width / 2 - lean / 2, y: height - 2 }
  const crown = { x: width / 2 + lean / 2, y: height * 0.36 }
  for (let step = 0; step <= 60; step += 1) {
    const t = step / 60
    const x = base.x + (crown.x - base.x) * t * t
    const y = base.y + (crown.y - base.y) * t
    const half = 2.6 - t * 1.1
    for (let offset = -Math.round(half); offset <= Math.round(half); offset += 1)
      put(tree, Math.round(x + offset), Math.round(y), shade(broad ? RAMPS.bamboo : RAMPS.shingle, 0.7 - (offset + half) * 0.13 - (Math.round(y) % 4 === 0 ? 0.34 : 0)))
  }
  const fronds = broad ? 7 : 9
  const order = Array.from({ length: fronds }, (_, index) => index).sort((a, b) => Math.sin((a / fronds) * Math.PI * 2) - Math.sin((b / fronds) * Math.PI * 2))
  for (const index of order) {
    const angle = (index / fronds) * Math.PI * 2 + random() * 0.35
    const reach = (broad ? 17 : 21) * size * (0.86 + random() * 0.24)
    const rise = 10 * size
    for (let step = 0; step <= 44; step += 1) {
      const t = step / 44
      const x = crown.x + Math.cos(angle) * reach * t
      const y = crown.y + Math.sin(angle) * reach * 0.42 * t - rise * Math.sin(t * Math.PI * 0.62) + rise * 1.15 * t * t
      const blade = (broad ? 5.2 : 3.8) * size * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) + 0.6
      for (let hang = -Math.round(blade * 0.45); hang <= Math.round(blade); hang += 1) {
        if (!broad && hang > 0 && step % 3 === 0) continue
        const light = 0.66 - Math.sin(angle) * 0.1 - Math.cos(angle) * 0.14 - (hang > 0 ? hang * 0.11 : 0.02) + (hang === -1 ? 0.18 : 0)
        put(tree, Math.round(x), Math.round(y + hang), shade(leaves, light))
      }
    }
  }
  if (!broad) for (const [dx, dy] of [[-2, 2], [1, 3], [3, 1]]) {
    put(tree, Math.round(crown.x + dx), Math.round(crown.y + dy), RAMPS.wood[3])
    put(tree, Math.round(crown.x + dx + 1), Math.round(crown.y + dy), RAMPS.wood[2])
    put(tree, Math.round(crown.x + dx), Math.round(crown.y + dy + 1), RAMPS.wood[1])
  }
  outline(tree, leaves[0], leaves[1])
  return tree
}

function bamboo(seed: number, size: number): Sprite {
  const random = sequence(seed)
  const width = Math.round(34 * size)
  const height = Math.round(58 * size)
  const grove = sprite(width, height)
  const stalks = 6
  for (let index = 0; index < stalks; index += 1) {
    const x = Math.round(5 + (index / (stalks - 1)) * (width - 11) + (random() - 0.5) * 3)
    const top = Math.round(height * (0.08 + random() * 0.2))
    const back = index % 2 === 0
    for (let y = top; y < height - 1 - (back ? 3 : 0); y += 1) {
      const bend = Math.round(((height - y) / height) ** 2 * (index - stalks / 2) * 1.6)
      const joint = (y + index * 3) % 9 === 0
      put(grove, x + bend, y, joint ? RAMPS.bamboo[1] : RAMPS.bamboo[back ? 2 : 4])
      put(grove, x + bend + 1, y, joint ? RAMPS.bamboo[1] : RAMPS.bamboo[back ? 1 : 3])
      if (joint && y < height * 0.72) {
        const side = random() > 0.5 ? 1 : -1
        const spread = 5 + Math.round(random() * 4)
        for (let leaf = 0; leaf < 3; leaf += 1) {
          line(grove, x + bend, y, x + bend + side * spread, y + leaf * 2 - 1, RAMPS.leaf[back ? 2 : 3 + (leaf === 0 ? 1 : 0)])
          line(grove, x + bend, y + 1, x + bend + side * (spread - 2), y + leaf * 2, RAMPS.leaf[2])
        }
      }
    }
  }
  outline(grove, RAMPS.bamboo[0], RAMPS.bamboo[1])
  return grove
}

function agave(seed: number): Sprite {
  const random = sequence(seed)
  const plant = sprite(30, 22)
  const ramp = RAMPS.mint
  const leaves = 11
  for (const pass of [0, 1]) {
    for (let index = pass; index < leaves; index += 2) {
      const angle = Math.PI + (index / (leaves - 1)) * Math.PI
      const reach = 12 + random() * 2
      for (let step = 0; step <= 16; step += 1) {
        const t = step / 16
        const x = 15 + Math.cos(angle) * reach * t
        const y = 19 + Math.sin(angle) * reach * 1.16 * t
        const half = 1.9 * (1 - t) + 0.2
        for (let offset = -Math.round(half); offset <= Math.round(half); offset += 1)
          put(plant, Math.round(x + offset), Math.round(y), shade(ramp, 0.62 - pass * -0.1 - offset * 0.16 - (1 - t) * 0.28))
        if (step === 16) put(plant, Math.round(x), Math.round(y), RAMPS.rose[2])
      }
    }
  }
  outline(plant, ramp[0], ramp[1])
  return plant
}

function cactus(seed: number): Sprite {
  const plant = sprite(28, 38)
  const ramp = RAMPS.leaf
  const arm = (x: number, top: number, bottom: number, half: number) => {
    for (let y = top; y <= bottom; y += 1) for (let offset = -half; offset <= half; offset += 1) {
      if ((y === top) && Math.abs(offset) === half) continue
      const rib = (offset + half) % 2 === 1
      put(plant, x + offset, y, shade(ramp, 0.7 - (offset + half) * 0.12 - (rib ? 0.2 : 0)))
    }
  }
  const high = 5 + Math.round(hash2(seed, 1) * 6)
  arm(6, 14 + high - 5, 23, 2)
  arm(22, 9 + high - 5, 20, 2)
  for (let x = 6; x < 13; x += 1) for (let y = 21; y <= 24; y += 1) put(plant, x, y, shade(ramp, 0.46 - (y - 21) * 0.1))
  for (let x = 16; x < 22; x += 1) for (let y = 18; y <= 21; y += 1) put(plant, x, y, shade(ramp, 0.4 - (y - 18) * 0.1))
  arm(14, high, 35, 3)
  for (const [x, y] of [[14, high - 1], [6, 13 + high - 5], [22, 8 + high - 5]]) {
    put(plant, x, y, RAMPS.pink[3]); put(plant, x - 1, y, RAMPS.pink[4]); put(plant, x + 1, y, RAMPS.pink[2])
  }
  outline(plant, ramp[0], ramp[1])
  return plant
}

function bush(ramp: Ramp, seed: number, berries?: Color): Sprite {
  const random = sequence(seed)
  const plant = sprite(24, 19)
  foliage(plant, [
    { x: 8, y: 11, r: 5.6, z: 0 }, { x: 16, y: 11, r: 5.4, z: 1 }, { x: 12, y: 8, r: 5.8, z: 2 },
  ], ramp, seed, 17)
  if (berries !== undefined) for (let index = 0; index < 9; index += 1) {
    const x = 4 + Math.round(random() * 16)
    const y = 5 + Math.round(random() * 9)
    if (at(plant, x, y) !== CLEAR && at(plant, x + 1, y) !== CLEAR) { put(plant, x, y, berries); put(plant, x + 1, y, berries) }
  }
  outline(plant, ramp[0], ramp[1])
  return plant
}

const PETALS: readonly RampName[] = ['red', 'gold', 'pink', 'violet', 'white', 'orange', 'indigo']

function flowers(seed: number): Sprite {
  const random = sequence(seed)
  const patch = sprite(20, 17)
  const petals = RAMPS[PETALS[seed % PETALS.length]]
  // Leaves first, so every bloom sits in greenery instead of floating on the lawn.
  for (let index = 0; index < 22; index += 1) {
    const x = 2 + Math.round(random() * 15)
    const y = 9 + Math.round(random() * 5)
    line(patch, x, y + 2, x + Math.round((random() - 0.5) * 3), y - 2, RAMPS.leaf[1 + Math.floor(random() * 3)])
  }
  const blooms = [[4, 8], [10, 5], [15, 9], [7, 12], [13, 13]]
  blooms.forEach(([bx, by], index) => {
    const x = bx + Math.round((random() - 0.5) * 2)
    const y = by + Math.round((random() - 0.5) * 2)
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) put(patch, x + dx, y + dy, petals[dy < 0 || dx < 0 ? 4 : 3])
    if (index % 2 === 0) for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(patch, x + dx, y + dy, petals[dy < 0 ? 3 : 2])
    put(patch, x, y, petals === RAMPS.gold ? RAMPS.orange[2] : RAMPS.gold[4])
  })
  return patch
}

function reeds(seed: number): Sprite {
  const random = sequence(seed)
  const patch = sprite(16, 22)
  for (let index = 0; index < 7; index += 1) {
    const x = 2 + index * 2
    const top = 3 + Math.round(random() * 7)
    const bend = Math.round((random() - 0.5) * 3)
    line(patch, x, 21, x + bend, top, RAMPS.bamboo[index % 2 ? 2 : 3])
    if (index % 3 === 1) for (let y = top - 2; y < top + 3; y += 1) put(patch, x + bend, y, RAMPS.wood[y < top ? 3 : 2])
  }
  return patch
}

const BARE_IN_SNOW: Partial<Record<PlantKind, Ramp>> = { oak: RAMPS.wood, maple: RAMPS.wood, blossom: RAMPS.shingle, birch: RAMPS.white }

export function plant(kind: PlantKind, seed: number, size = 1, snowy = false): Sprite {
  const bark = BARE_IN_SNOW[kind]
  if (snowy && bark) return bare(bark, seed, size)
  switch (kind) {
    case 'oak': return leafy(RAMPS.oak, RAMPS.wood, seed, size)
    case 'maple': return leafy(RAMPS.autumn, RAMPS.wood, seed, size)
    case 'blossom': return leafy(RAMPS.blossom, RAMPS.shingle, seed, size)
    case 'olive': return leafy(RAMPS.olive, RAMPS.shingle, seed, size * 0.88, snowy)
    case 'citrus': return leafy(RAMPS.oak, RAMPS.wood, seed, size * 0.88, snowy, RAMPS.orange[3])
    case 'birch': return birch(seed, size, RAMPS.leaf)
    case 'pine': return pine(RAMPS.pine, seed, size, snowy)
    case 'cypress': return cypress(seed, size, snowy)
    case 'palm': return palm(seed, size, RAMPS.palm, false)
    case 'banana': return palm(seed, size * 0.82, RAMPS.leaf, true)
    case 'bamboo': return bamboo(seed, size)
    case 'agave': return agave(seed)
    case 'cactus': return cactus(seed)
    case 'bush': { const shrub = bush(RAMPS.oak, seed, seed % 3 === 0 ? RAMPS.red[3] : undefined); if (snowy) settle(shrub, seed); return shrub }
    case 'flowers': return flowers(seed)
    case 'reeds': return reeds(seed)
  }
}
