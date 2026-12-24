import { hash2, noise2, sequence } from '../../../domain/world/noise'
import { ACCENTS, CLEAR, RAMPS, type Ramp } from './palette'
import { disc, line, outline, put, rect, shade, sprite, type Sprite } from './pixels'

/** A standing thing: its picture, what glows after dark, and where it touches the ground. */
export interface Prop {
  art: Sprite
  glow: Sprite | null
  anchor: { x: number; y: number }
}

const finish = (art: Sprite, glow: Sprite | null, x: number, y: number): Prop => {
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  if (glow) for (let index = 0; index < glow.data.length; index += 1) if (art.data[index] === CLEAR) glow.data[index] = CLEAR
  return { art, glow, anchor: { x, y } }
}

const stoneRing = (target: Sprite, cx: number, cy: number, rx: number, ry: number, height: number, ramp: Ramp, seed: number) => {
  for (let x = -Math.floor(rx); x <= rx; x += 1) {
    const edge = Math.round(ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)))
    for (let y = 0; y < height; y += 1) {
      const block = Math.floor((x + 200 + (Math.floor(y / 4) % 2) * 4) / 8)
      const seam = (x + 200 + (Math.floor(y / 4) % 2) * 4) % 8 === 7 || y % 4 === 3
      put(target, cx + x, cy + edge + y, shade(ramp, seam ? 0.16 : 0.62 - (x / rx) * 0.26 + (hash2(block, y >> 2, seed) - 0.5) * 0.2))
    }
  }
}

/** One frame of the square's fountain; four frames loop. */
export function fountain(frame: number, ramp: Ramp = RAMPS.stone): Prop {
  const art = sprite(70, 62)
  const cx = 35
  const cy = 38
  stoneRing(art, cx, cy, 31, 12, 8, ramp, 4)
  disc(art, cx, cy, 31.4, 12.4, ramp[4])
  disc(art, cx, cy + 0.6, 28.6, 10.4, ramp[2])
  for (let y = -11; y <= 11; y += 1) for (let x = -28; x <= 28; x += 1) {
    const reach = (x / 28) ** 2 + (y / 9.6) ** 2
    if (reach > 1) continue
    const ripple = Math.sin(Math.sqrt(x * x + y * y * 7) * 0.8 - frame * (Math.PI / 2))
    const tone = reach > 0.8 && y < 0 ? RAMPS.water[1] : ripple > 0.72 ? RAMPS.water[5] : ripple > 0.1 ? RAMPS.water[4] : RAMPS.water[3]
    put(art, cx + x, cy + y + 1, tone)
  }
  // Pedestal and upper bowl.
  for (let y = 0; y < 18; y += 1) {
    const half = y < 4 ? 4 : y < 12 ? 3 : 4 + (y - 12) * 0.6
    for (let x = -Math.round(half); x <= half; x += 1) put(art, cx + x, cy - 14 + y, shade(ramp, 0.74 - ((x + half) / (half * 2)) * 0.55))
  }
  disc(art, cx, cy - 15, 13, 4.6, ramp[2])
  disc(art, cx, cy - 17, 13, 4.4, ramp[4])
  disc(art, cx, cy - 17, 11, 3.2, RAMPS.water[4])
  for (let y = 0; y < 9; y += 1) put(art, cx + (y % 2), cy - 26 + y, y < 3 ? ACCENTS.foam : RAMPS.water[5])
  put(art, cx - 1, cy - 25 + (frame % 2), ACCENTS.foam)
  // Water arcs falling from bowl to basin.
  for (const side of [-1, 1]) for (const reach of [11, 6]) {
    for (let step = 0; step < 14; step += 1) {
      const t = step / 13
      const x = cx + side * (reach + t * 7)
      const y = cy - 17 + t * t * 18 + (reach === 6 ? 3 : 0)
      if ((step + frame) % 4 === 3) continue
      put(art, Math.round(x), Math.round(y), (step + frame) % 4 === 0 ? ACCENTS.foam : RAMPS.water[5])
      put(art, Math.round(x), Math.round(y) + 1, RAMPS.water[4])
    }
    const splash = cx + side * (reach + 7)
    put(art, splash - 1, cy + 1 + (frame % 2), ACCENTS.foam); put(art, splash + 2, cy + 2 - (frame % 2), ACCENTS.foam)
  }
  return finish(art, null, cx, cy + 17)
}

export function well(roofPaint: Ramp): Prop {
  const art = sprite(46, 58)
  const cx = 23
  stoneRing(art, cx, 38, 15, 6, 11, RAMPS.stone, 9)
  disc(art, cx, 38, 15.4, 6.4, RAMPS.stone[4]); disc(art, cx, 38.4, 12, 4.4, RAMPS.water[1]); disc(art, cx - 3, 39, 5, 1.4, RAMPS.water[3])
  for (const x of [cx - 15, cx + 13]) { rect(art, x, 16, 3, 24, RAMPS.wood[3]); rect(art, x, 16, 1, 24, RAMPS.wood[4]); rect(art, x + 2, 16, 1, 24, RAMPS.wood[1]) }
  rect(art, cx - 13, 21, 27, 3, RAMPS.wood[2]); rect(art, cx - 13, 21, 27, 1, RAMPS.wood[4])
  line(art, cx, 24, cx, 31, RAMPS.cream[2]); rect(art, cx - 3, 30, 7, 6, RAMPS.wood[3]); rect(art, cx - 3, 30, 7, 1, RAMPS.silver[3]); rect(art, cx + 2, 31, 2, 5, RAMPS.wood[1])
  for (let y = 0; y < 13; y += 1) for (let x = -21; x < 21; x += 1) {
    if (Math.abs(x + 0.5) > 13 + y * 0.6) continue
    put(art, cx + x, 6 + y, shade(roofPaint, 0.72 - (x / 21) * 0.2 - (y % 4 === 3 ? 0.4 : 0) + (hash2((x + 40) >> 2, y >> 2) - 0.5) * 0.2))
  }
  rect(art, cx - 14, 5, 28, 1, roofPaint[5])
  return finish(art, null, cx, 54)
}

/** An open-sided hall over the square, dressed for a gathering. */
export function pavilion(roofPaint: Ramp, cloth: Ramp): Prop {
  const art = sprite(124, 104)
  const glow = sprite(124, 104)
  const cx = 62
  const base = 96
  for (const x of [cx - 46, cx - 17, cx + 13, cx + 42]) {
    rect(art, x, 42, 5, base - 42, RAMPS.wood[3]); rect(art, x, 42, 1, base - 42, RAMPS.wood[5]); rect(art, x + 4, 42, 1, base - 42, RAMPS.wood[1])
    rect(art, x - 2, base - 5, 9, 5, RAMPS.stone[3]); rect(art, x - 2, base - 5, 9, 1, RAMPS.stone[5]); rect(art, x - 2, base - 1, 9, 1, RAMPS.stone[1])
  }
  for (let y = 0; y < 34; y += 1) {
    const half = 28 + y * 0.86
    for (let x = -Math.round(half); x < half; x += 1) {
      const row = Math.floor(y / 5)
      const seam = (x + 400 + (row % 2) * 3) % 6
      const hip = Math.abs(x) > half - 2
      const light = 0.76 - (x / half) * 0.2 - (y / 34) * 0.16 + (hash2(Math.floor((x + 400 + (row % 2) * 3) / 6), row, 8) - 0.5) * 0.2 - (y % 5 === 4 ? 0.36 : 0) - (seam === 0 ? 0.16 : 0)
      put(art, cx + x, 10 + y, hip ? roofPaint[x < 0 ? 5 : 1] : shade(roofPaint, light))
    }
  }
  rect(art, cx - 28, 8, 56, 2, roofPaint[5]); rect(art, cx - 58, 44, 116, 2, RAMPS.wood[1])
  rect(art, cx - 5, 2, 10, 7, RAMPS.wood[3]); rect(art, cx - 5, 2, 10, 1, RAMPS.wood[5]); disc(art, cx, 1.5, 2, 1.6, RAMPS.gold[4])
  // Bunting between the posts, with lights under it.
  for (let x = -52; x <= 52; x += 1) {
    const sag = Math.round(Math.sin((((x + 52) % 30) / 30) * Math.PI) * 5)
    put(art, cx + x, 47 + sag, RAMPS.black[1])
    if ((x + 52) % 7 === 2) {
      const flag = [cloth, RAMPS.gold, RAMPS.cream][Math.floor((x + 52) / 7) % 3]
      rect(art, cx + x, 48 + sag, 4, 2, flag[4]); rect(art, cx + x + 1, 50 + sag, 2, 2, flag[3])
    }
    if ((x + 52) % 7 === 0) { put(art, cx + x, 48 + sag, ACCENTS.windowHot); put(glow, cx + x, 48 + sag, ACCENTS.windowHot); put(glow, cx + x, 49 + sag, ACCENTS.windowGlow) }
  }
  return finish(art, glow, cx, base)
}

export function lamp(): Prop {
  const art = sprite(16, 44)
  const glow = sprite(16, 44)
  rect(art, 7, 14, 2, 26, RAMPS.black[3]); rect(art, 7, 14, 1, 26, RAMPS.black[4])
  rect(art, 5, 38, 6, 2, RAMPS.black[3]); rect(art, 4, 40, 8, 2, RAMPS.black[2])
  rect(art, 4, 3, 8, 2, RAMPS.black[3]); rect(art, 6, 1, 4, 2, RAMPS.black[4])
  rect(art, 4, 5, 8, 8, RAMPS.cream[4]); rect(art, 4, 5, 2, 8, RAMPS.cream[5]); rect(art, 10, 5, 2, 8, RAMPS.cream[2])
  rect(art, 4, 13, 8, 1, RAMPS.black[3])
  rect(glow, 4, 5, 8, 8, ACCENTS.windowGlow); rect(glow, 6, 6, 4, 6, ACCENTS.windowHot)
  return finish(art, glow, 8, 42)
}

export function paperLantern(cloth: Ramp): Prop {
  const art = sprite(20, 42)
  const glow = sprite(20, 42)
  rect(art, 3, 6, 2, 34, RAMPS.wood[3]); rect(art, 3, 6, 1, 34, RAMPS.wood[4])
  rect(art, 3, 6, 11, 2, RAMPS.wood[3]); rect(art, 3, 6, 11, 1, RAMPS.wood[5])
  put(art, 12, 8, RAMPS.black[1])
  disc(art, 12.5, 15, 4.6, 5.4, cloth[3]); disc(art, 11.4, 14, 2.4, 3.6, cloth[4])
  for (const y of [12, 15, 18]) line(art, 9, y, 16, y, cloth[2])
  rect(art, 10, 9, 5, 1, RAMPS.black[2]); rect(art, 10, 20, 5, 1, RAMPS.black[2]); rect(art, 12, 21, 1, 3, RAMPS.gold[3])
  disc(glow, 12.5, 15, 4.4, 5.2, ACCENTS.windowGlow); disc(glow, 12, 15, 2.4, 3.4, ACCENTS.windowHot)
  return finish(art, glow, 5, 40)
}

export function bench(): Prop {
  const art = sprite(32, 20)
  for (const y of [3, 7]) { rect(art, 2, y, 28, 3, RAMPS.wood[4]); rect(art, 2, y + 2, 28, 1, RAMPS.wood[2]) }
  rect(art, 1, 11, 30, 3, RAMPS.wood[5]); rect(art, 1, 13, 30, 1, RAMPS.wood[2])
  for (const x of [3, 26]) { rect(art, x, 2, 3, 16, RAMPS.black[2]); rect(art, x, 2, 1, 16, RAMPS.black[3]) }
  return finish(art, null, 16, 18)
}

export function noticeBoard(): Prop {
  const art = sprite(34, 34)
  for (const x of [4, 27]) { rect(art, x, 4, 3, 28, RAMPS.wood[2]); rect(art, x, 4, 1, 28, RAMPS.wood[4]) }
  rect(art, 2, 6, 30, 18, RAMPS.wood[2]); rect(art, 3, 7, 28, 16, RAMPS.shingle[4])
  for (const [x, y, tone] of [[5, 9, 'cream'], [13, 8, 'gold'], [22, 9, 'cream'], [8, 16, 'pink'], [17, 15, 'cream'], [25, 17, 'mint']] as const) {
    rect(art, x, y, 6, 6, RAMPS[tone][4]); put(art, x + 2, y, RAMPS.red[2])
    for (const row of [2, 4]) rect(art, x + 1, y + row, 4 - (row === 4 ? 1 : 0), 1, RAMPS[tone][1])
  }
  for (let y = 0; y < 5; y += 1) rect(art, 1 + (4 - y) * 0, 1 + y, 32, 1, y === 0 ? RAMPS.clay[5] : y === 4 ? RAMPS.clay[1] : RAMPS.clay[3])
  return finish(art, null, 17, 32)
}

/** A small table under a sunshade, with two stools. */
export function cafeTable(cloth: Ramp): Prop {
  const art = sprite(42, 42)
  const cx = 21
  rect(art, cx, 12, 2, 18, RAMPS.wood[4]); rect(art, cx + 1, 12, 1, 18, RAMPS.wood[2])
  disc(art, cx + 0.5, 31, 11, 4.4, RAMPS.wood[1]); disc(art, cx + 0.5, 29.6, 11, 4.4, RAMPS.wood[4]); disc(art, cx - 2, 29, 6, 2, RAMPS.wood[5])
  rect(art, cx - 6, 26, 3, 3, RAMPS.white[4]); rect(art, cx - 6, 26, 3, 1, RAMPS.wood[2]); rect(art, cx + 5, 27, 3, 2, RAMPS.gold[3])
  rect(art, cx, 34, 2, 4, RAMPS.wood[2])
  for (const x of [5, 32]) { disc(art, x + 2, 34, 4, 2, RAMPS.wood[5]); rect(art, x, 35, 1, 4, RAMPS.wood[2]); rect(art, x + 4, 35, 1, 4, RAMPS.wood[2]) }
  for (let y = 0; y < 11; y += 1) {
    const half = Math.round(3 + Math.sqrt(y / 11) * 15)
    for (let x = -half; x <= half; x += 1) {
      const wedge = Math.floor(((x / half) * 0.5 + 0.5) * 5.99)
      const base = wedge % 2 === 0 ? cloth : RAMPS.cream
      put(art, cx + x, 4 + y, y === 10 ? base[2] : shade(base, 0.86 - (x / half) * 0.26 - y * 0.018))
    }
  }
  rect(art, cx, 2, 2, 2, RAMPS.gold[4])
  return finish(art, null, cx, 38)
}

export function woodpile(): Prop {
  const art = sprite(34, 22)
  for (const [row, count, offset] of [[0, 4, 1], [1, 3, 5], [2, 2, 9]] as const) for (let index = 0; index < count; index += 1) {
    const x = offset + index * 8 + 4
    const y = 16 - row * 6
    disc(art, x, y, 3.8, 3.4, RAMPS.wood[2]); disc(art, x, y, 3, 2.6, RAMPS.wood[5]); disc(art, x, y, 1.6, 1.4, RAMPS.wood[4]); put(art, x, y, RAMPS.wood[2])
  }
  return finish(art, null, 17, 20)
}

export function haystack(): Prop {
  const art = sprite(30, 26)
  for (let y = 0; y < 20; y += 1) {
    const half = 12.5 * Math.sqrt(Math.min(1, (y + 1) / 12))
    for (let x = -Math.round(half); x <= half; x += 1) put(art, 15 + x, 3 + y, shade(RAMPS.thatch, 0.78 - (x / 13) * 0.26 - (y / 20) * 0.2 + (noise2(x / 1.2, y / 4, 3) - 0.5) * 0.5))
  }
  return finish(art, null, 15, 23)
}

export function rock(seed: number, ramp: Ramp = RAMPS.stone): Prop {
  const random = sequence(seed)
  const rx = 6 + random() * 4
  const ry = 4.4 + random() * 2.4
  const art = sprite(24, 18)
  for (let y = -8; y <= 7; y += 1) for (let x = -11; x <= 11; x += 1) {
    const bump = 1 + (noise2(x / 3 + 9, y / 3, seed) - 0.5) * 0.5
    if ((x / rx) ** 2 + (y / ry) ** 2 > bump) continue
    put(art, 12 + x, 9 + y, shade(ramp, 0.62 - (x / rx) * 0.22 - (y / ry) * 0.36 + (noise2(x / 2, y / 2, seed + 1) - 0.5) * 0.3))
  }
  return finish(art, null, 12, 15)
}

/** Low fences come in one-tile runs so the map can lay them end to end. */
export function fence(vertical: boolean, ramp: Ramp = RAMPS.wood): Prop {
  const art = sprite(18, 22)
  if (vertical) {
    for (const y of [2, 14]) { rect(art, 7, y, 4, 8, ramp[3]); rect(art, 7, y, 1, 8, ramp[5]); rect(art, 10, y, 1, 8, ramp[1]) }
    rect(art, 8, 6, 2, 14, ramp[4]); rect(art, 9, 6, 1, 14, ramp[2])
    return finish(art, null, 9, 20)
  }
  for (const y of [8, 13]) { rect(art, 0, y, 18, 2, ramp[4]); rect(art, 0, y + 2, 18, 1, ramp[2]) }
  for (const x of [3, 12]) { rect(art, x, 4, 4, 16, ramp[3]); rect(art, x, 4, 1, 16, ramp[5]); rect(art, x + 3, 4, 1, 16, ramp[1]); rect(art, x + 1, 3, 2, 1, ramp[5]) }
  return finish(art, null, 9, 20)
}

/** Rows of growing things. `stage` runs from bare seedlings to a heavy crop. */
export function crop(kind: number, stage: number): Prop {
  const art = sprite(16, 22)
  const fruit = [RAMPS.red, RAMPS.gold, RAMPS.violet, RAMPS.orange][kind % 4]
  const tall = 4 + stage * 4
  for (const x of [4, 11]) {
    line(art, x, 19, x, 19 - tall, RAMPS.leaf[2])
    for (let leaf = 0; leaf < 1 + stage; leaf += 1) {
      const y = 18 - leaf * 4
      for (const side of [-1, 1]) { line(art, x, y, x + side * 3, y - 2, RAMPS.leaf[side < 0 ? 4 : 3]); put(art, x + side * 2, y - 2, RAMPS.leaf[5]) }
    }
    if (stage > 1) for (const [dx, dy] of [[-2, -5], [2, -9], [0, -13]]) { rect(art, x + dx, 19 + dy, 2, 2, fruit[3]); put(art, x + dx, 19 + dy, fruit[5]); put(art, x + dx + 1, 20 + dy, fruit[1]) }
  }
  return { art, glow: null, anchor: { x: 8, y: 19 } }
}

/** Glass on a light frame, green inside. */
export function greenhouse(frame: Ramp): Prop {
  const art = sprite(104, 78)
  const glow = sprite(104, 78)
  const left = 6
  const width = 92
  for (let y = 0; y < 30; y += 1) for (let x = 0; x < width; x += 1) {
    const curve = 26 * (1 - Math.sqrt(Math.max(0, 1 - ((x - width / 2) / (width / 2)) ** 2)))
    if (y < curve * 0.9) continue
    const rib = x % 15 === 0 || x === width - 1 || y === 29 || y - curve * 0.9 < 2
    const shine = (x + y * 2) % 30 < 4
    const leafy = noise2(x / 5, y / 5, 12) > 0.6 && y > 13
    put(art, left + x, 8 + y, rib ? frame[4] : shine ? ACCENTS.glassShine : leafy ? RAMPS.leaf[3] : RAMPS.water[4])
    if (!rib) put(glow, left + x, 8 + y, ACCENTS.windowGlow)
  }
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < width; x += 1) {
    const rib = x % 15 === 0 || x === width - 1 || y === 0 || y === 14
    if (y > 25) { put(art, left + x, 38 + y, shade(RAMPS.brick, y % 3 === 2 || (x + (y > 28 ? 3 : 0)) % 7 === 6 ? 0.2 : 0.6 - x / width * 0.2)); continue }
    const plant = noise2(x / 4, y / 5, 31) * 26 > 25 - y
    const bloom = plant && hash2(x >> 1, y >> 1, 4) > 0.9
    const shine = (x - y + 60) % 30 < 3
    put(art, left + x, 38 + y, rib ? frame[y === 0 ? 5 : 3] : bloom ? RAMPS.pink[4] : plant ? RAMPS.leaf[(x + y) % 3 ? 2 : 3] : shine ? ACCENTS.glassShine : RAMPS.water[5])
    if (!rib) put(glow, left + x, 38 + y, plant ? RAMPS.leaf[4] : ACCENTS.windowGlow)
  }
  rect(art, left + 39, 46, 14, 24, frame[3]); rect(art, left + 41, 48, 10, 20, ACCENTS.glassDay); rect(art, left + 41, 57, 10, 1, frame[4]); rect(art, left + 46, 48, 1, 20, frame[4]); rect(art, left + 42, 49, 2, 4, ACCENTS.glassShine)
  return finish(art, glow, 52, 70)
}

/** An arch of climbing flowers over a path. */
export function trellis(petals: Ramp): Prop {
  const art = sprite(44, 46)
  for (const x of [4, 36]) { rect(art, x, 12, 4, 31, RAMPS.white[4]); rect(art, x + 3, 12, 1, 31, RAMPS.white[2]); for (let y = 16; y < 40; y += 5) rect(art, x, y, 4, 1, RAMPS.white[2]) }
  for (let x = -20; x <= 20; x += 1) {
    const y = 13 - Math.round(Math.sqrt(Math.max(0, 1 - (x / 20) ** 2)) * 9)
    rect(art, 22 + x, y, 1, 4, RAMPS.white[4])
    for (let hang = -2; hang < 6 + noise2(x / 3, 1, 5) * 5; hang += 1) {
      if (hash2(x, hang, 6) > 0.86) continue
      const bloom = hash2(x >> 1, hang >> 1, 8) > 0.72
      put(art, 22 + x, y + hang, bloom ? petals[hang % 2 ? 4 : 3] : shade(RAMPS.leaf, 0.72 - hang * 0.07 - x * 0.008))
    }
  }
  return finish(art, null, 22, 43)
}

/** A fishing boat rocking at its mooring; the scene moves it, not the art. */
export function boat(paint: Ramp, sail: boolean): Prop {
  const art = sprite(66, 66)
  const cx = 33
  if (sail) {
    rect(art, cx - 1, 6, 2, 42, RAMPS.wood[3]); rect(art, cx, 6, 1, 42, RAMPS.wood[1])
    for (let y = 0; y < 30; y += 1) for (let x = 0; x < Math.round(3 + y * 0.66 + Math.sin((y / 30) * Math.PI) * 4); x += 1) put(art, cx + 2 + x, 9 + y, shade(RAMPS.cream, 0.9 - x * 0.02 - (y % 10 === 9 ? 0.2 : 0)))
    for (let y = 0; y < 22; y += 1) for (let x = 0; x < Math.round(2 + y * 0.5); x += 1) put(art, cx - 3 - x, 15 + y, shade(paint, 0.7 - x * 0.02))
  }
  for (let y = 0; y < 13; y += 1) {
    const half = 27 - (y ** 1.7) * 0.16 - (y > 9 ? (y - 9) * 2 : 0)
    for (let x = -Math.round(half); x <= half; x += 1) {
      const sheer = Math.round((Math.abs(x) / 27) ** 2 * 5)
      put(art, cx + x, 48 + y - sheer, y < 2 ? RAMPS.wood[y === 0 ? 5 : 2] : y < 5 ? RAMPS.cream[4] : shade(paint, 0.66 - (x / 27) * 0.24 - (y % 4 === 3 ? 0.2 : 0)))
    }
  }
  rect(art, cx - 14, 47, 9, 3, RAMPS.wood[3]); rect(art, cx + 8, 47, 8, 3, RAMPS.wood[3])
  return finish(art, null, cx, 58)
}

export function lighthouse(paint: Ramp): Prop {
  const art = sprite(54, 128)
  const glow = sprite(54, 128)
  const cx = 27
  for (let y = 0; y < 86; y += 1) {
    const half = 10 + (y / 86) * 7
    const band = Math.floor(y / 17) % 2 === 0
    for (let x = -Math.round(half); x <= half; x += 1) put(art, cx + x, 34 + y, shade(band ? RAMPS.white : paint, 0.8 - ((x + half) / (half * 2)) * 0.56))
  }
  rect(art, cx - 14, 30, 29, 4, RAMPS.black[3]); rect(art, cx - 14, 30, 29, 1, RAMPS.black[5])
  for (let x = -13; x <= 13; x += 4) rect(art, cx + x, 25, 1, 5, RAMPS.black[3])
  rect(art, cx - 13, 24, 27, 1, RAMPS.black[4])
  rect(art, cx - 8, 14, 17, 16, ACCENTS.glassShine); rect(art, cx - 8, 14, 17, 2, ACCENTS.glassDay); for (const x of [-8, -3, 3, 8]) rect(art, cx + x, 14, 1, 16, RAMPS.black[3])
  rect(glow, cx - 7, 15, 15, 14, ACCENTS.windowHot)
  for (let y = 0; y < 9; y += 1) for (let x = -Math.round(3 + y * 0.9); x <= 3 + y * 0.9; x += 1) put(art, cx + x, 5 + y, shade(paint, 0.7 - x * 0.03))
  rect(art, cx - 1, 1, 2, 5, RAMPS.black[3])
  rect(art, cx - 5, 104, 11, 16, RAMPS.wood[2]); rect(art, cx - 4, 105, 9, 15, RAMPS.wood[3]); rect(art, cx + 2, 112, 1, 2, RAMPS.gold[4])
  for (const y of [52, 78]) { rect(art, cx - 3, y, 6, 8, RAMPS.black[2]); rect(art, cx - 2, y + 1, 4, 6, ACCENTS.glassDay); rect(glow, cx - 2, y + 1, 4, 6, ACCENTS.windowGlow) }
  return finish(art, glow, cx, 120)
}

/** The round body of a windmill; `sails` draws the part that turns. */
export function windmill(paint: Ramp, cap: Ramp): Prop {
  const art = sprite(66, 96)
  const cx = 33
  for (let y = 0; y < 54; y += 1) {
    const half = 15 + (y / 54) * 5
    for (let x = -Math.round(half); x <= half; x += 1) put(art, cx + x, 36 + y, shade(paint, 0.82 - ((x + half) / (half * 2)) * 0.5 + (noise2(x / 6, y / 5, 3) - 0.5) * 0.16))
  }
  for (let y = 0; y < 20; y += 1) for (let x = -Math.round(3 + y * 0.82); x <= 3 + y * 0.82; x += 1) put(art, cx + x, 17 + y, shade(cap, 0.76 - (x / 20) * 0.3 - (y % 5 === 4 ? 0.24 : 0) + (noise2(x / 1.4, y / 5, 9) - 0.5) * 0.34))
  rect(art, cx - 6, 72, 12, 18, RAMPS.cobalt[2]); rect(art, cx - 5, 73, 10, 17, RAMPS.cobalt[3]); rect(art, cx + 2, 81, 2, 2, RAMPS.gold[4])
  rect(art, cx + 7, 56, 7, 8, RAMPS.cobalt[2]); rect(art, cx + 8, 57, 5, 6, ACCENTS.glassDay)
  return finish(art, null, cx, 89)
}

/** Six cloth sails on a hub, turned to `angle` radians. */
export function sails(angle: number): Prop {
  const art = sprite(84, 84)
  const c = 42
  for (let arm = 0; arm < 6; arm += 1) {
    const a = angle + (arm * Math.PI) / 3
    const [ux, uy] = [Math.cos(a), Math.sin(a)]
    for (let r = 10; r < 38; r += 0.5) for (let w = 0; w < 2 + ((r - 8) / 30) * 10; w += 0.5) {
      put(art, Math.round(c + ux * r - uy * w), Math.round(c + uy * r + ux * w), shade(RAMPS.cream, 0.86 - (w / 12) * 0.3))
    }
    for (let r = 0; r < 40; r += 0.5) { put(art, Math.round(c + ux * r), Math.round(c + uy * r), RAMPS.wood[3]) }
  }
  disc(art, c, c, 3.4, 3.4, RAMPS.wood[2]); disc(art, c - 0.6, c - 0.6, 1.8, 1.8, RAMPS.wood[5])
  return finish(art, null, c, c)
}

export function flagpole(cloth: Ramp, frame: number): Prop {
  const art = sprite(34, 58)
  rect(art, 4, 4, 2, 50, RAMPS.silver[3]); rect(art, 5, 4, 1, 50, RAMPS.silver[1]); disc(art, 4.5, 3, 1.6, 1.6, RAMPS.gold[4]); rect(art, 1, 53, 8, 3, RAMPS.stone[3])
  for (let x = 0; x < 24; x += 1) {
    const wave = Math.round(Math.sin(x / 4 - frame * (Math.PI / 2)) * (x / 12))
    for (let y = 0; y < 14; y += 1) put(art, 6 + x, 7 + y + wave, shade(cloth, 0.66 + Math.cos(x / 4 - frame * (Math.PI / 2)) * 0.2 - (y > 11 ? 0.14 : 0)))
  }
  return finish(art, null, 5, 55)
}

/** Darken a sprite's own silhouette onto the ground beneath and to its right. */
export function groundShadow(width: number, depth: number): Sprite {
  const art = sprite(width, depth)
  for (let y = 0; y < depth; y += 1) for (let x = 0; x < width; x += 1)
    if (((x + 0.5 - width / 2) / (width / 2)) ** 2 + ((y + 0.5 - depth / 2) / (depth / 2)) ** 2 <= 1) put(art, x, y, ACCENTS.shadow)
  return art
}
