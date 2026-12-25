import { ACCENTS, RAMPS, type Ramp } from './palette'
import { disc, fromRows, line, outline, put, rect, shade, sprite, type Sprite } from './pixels'

/** Small pictures for the shop, the bag and the counters. Shop items are drawn by
 * id; anything new falls back to its category, so content can grow first. */
const SIZE = 24

const canvas = () => sprite(SIZE, SIZE)
const finish = (art: Sprite) => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return art }

function loaf(): Sprite {
  const art = canvas()
  for (let y = 7; y < 18; y += 1) for (let x = 2; x < 22; x += 1) {
    const top = 8 + ((x - 12) / 10) ** 2 * 4
    if (y < top || (y > 16 && (x < 3 || x > 20))) continue
    put(art, x, y, shade(RAMPS.ochre, 0.86 - (y - top) * 0.075 - (x / 22) * 0.16))
  }
  for (const x of [6, 11, 16]) { line(art, x, 9, x + 2, 13, RAMPS.cream[5]); line(art, x + 1, 9, x + 3, 13, RAMPS.ochre[2]) }
  return finish(art)
}

function teaTin(): Sprite {
  const art = canvas()
  for (let y = 7; y < 21; y += 1) for (let x = 5; x < 19; x += 1) put(art, x, y, shade(RAMPS.leaf, 0.76 - ((x - 5) / 14) * 0.5))
  rect(art, 5, 3, 14, 4, RAMPS.gold[3]); rect(art, 5, 3, 14, 1, RAMPS.gold[5]); rect(art, 5, 6, 14, 1, RAMPS.gold[1])
  rect(art, 8, 10, 8, 8, RAMPS.cream[4]); line(art, 12, 16, 10, 12, RAMPS.leaf[2]); line(art, 12, 16, 14, 12, RAMPS.leaf[3]); put(art, 12, 11, RAMPS.leaf[2])
  return finish(art)
}

function cup(): Sprite {
  const art = canvas()
  for (let y = 7; y < 20; y += 1) for (let x = 4; x < 17; x += 1) {
    if (y > 17 && (x < 6 || x > 14)) continue
    put(art, x, y, shade(RAMPS.white, 0.9 - ((x - 4) / 13) * 0.44))
  }
  for (const [x, y] of [[17, 9], [18, 9], [19, 10], [20, 11], [20, 12], [20, 13], [19, 14], [18, 15], [17, 15]]) { put(art, x, y, RAMPS.white[3]); put(art, x, y + 1, RAMPS.white[2]) }
  rect(art, 5, 7, 11, 2, RAMPS.wood[2])
  for (let x = 4; x < 17; x += 1) { put(art, x, 11 + (x % 4 < 2 ? 0 : 1), RAMPS.cobalt[3]); put(art, x, 15 - (x % 4 < 2 ? 0 : 1), RAMPS.cobalt[2]) }
  for (const x of [6, 10, 14]) put(art, x, 13, RAMPS.red[3])
  return finish(art)
}

function lanternIcon(): Sprite {
  const art = canvas()
  rect(art, 11, 1, 2, 4, RAMPS.black[3]); rect(art, 7, 4, 10, 2, RAMPS.black[3])
  for (let y = 6; y < 18; y += 1) for (let x = 5; x < 19; x += 1) {
    if (((x - 11.5) / 7) ** 2 + ((y - 11.5) / 7) ** 2 > 1) continue
    put(art, x, y, shade(RAMPS.red, 0.84 - ((x - 5) / 14) * 0.4 - (y % 3 === 0 ? 0.22 : 0)))
  }
  disc(art, 10, 11, 2.6, 3.4, ACCENTS.windowHot)
  rect(art, 7, 18, 10, 2, RAMPS.black[3]); rect(art, 11, 20, 2, 3, RAMPS.gold[3])
  return finish(art)
}

function basket(): Sprite {
  const art = canvas()
  for (let x = 4; x < 20; x += 1) { const y = 11 - Math.round(Math.sqrt(Math.max(0, 1 - ((x - 11.5) / 8) ** 2)) * 8); put(art, x, y, RAMPS.thatch[4]); put(art, x, y + 1, RAMPS.thatch[2]) }
  for (let y = 11; y < 21; y += 1) for (let x = 2 + Math.floor((y - 11) / 4); x < 22 - Math.floor((y - 11) / 4); x += 1) put(art, x, y, (Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? RAMPS.thatch[4] : RAMPS.thatch[2])
  rect(art, 1, 10, 22, 2, RAMPS.thatch[5])
  return finish(art)
}

function spices(): Sprite {
  const art = canvas()
  ;([[1, RAMPS.red], [9, RAMPS.gold], [17, RAMPS.leaf]] as const).forEach(([x, ramp], index) => {
    const top = index === 1 ? 5 : 8
    rect(art, x, top + 3, 6, 18 - top, ramp[3]); rect(art, x, top + 3, 1, 18 - top, ramp[5]); rect(art, x + 5, top + 3, 1, 18 - top, ramp[1])
    rect(art, x, top + 3, 6, 3, ACCENTS.glassShine); rect(art, x, top, 6, 3, RAMPS.wood[3]); rect(art, x, top, 6, 1, RAMPS.wood[5])
  })
  return finish(art)
}

function wateringCan(): Sprite {
  const art = canvas()
  for (let y = 9; y < 21; y += 1) for (let x = 7; x < 18; x += 1) put(art, x, y, shade(RAMPS.gold, 0.8 - ((x - 7) / 11) * 0.56))
  rect(art, 7, 9, 11, 1, RAMPS.gold[5]); rect(art, 7, 14, 11, 1, RAMPS.gold[1])
  line(art, 7, 17, 2, 10, RAMPS.gold[2]); line(art, 7, 16, 2, 9, RAMPS.gold[4]); rect(art, 0, 7, 4, 3, RAMPS.gold[3])
  for (const [x, y] of [[9, 7], [10, 5], [12, 4], [14, 4], [16, 5], [18, 7], [20, 10], [20, 13], [18, 16]]) { put(art, x, y, RAMPS.gold[4]); put(art, x, y + 1, RAMPS.gold[2]) }
  return finish(art)
}

function bannerIcon(): Sprite {
  const art = canvas()
  rect(art, 1, 3, 22, 2, RAMPS.wood[4]); rect(art, 1, 4, 22, 1, RAMPS.wood[2])
  for (let y = 5; y < 21; y += 1) for (let x = 4; x < 20; x += 1) {
    if (y > 16 && Math.abs(x - 11.5) < (y - 16) * 1.6) continue
    put(art, x, y, x === 4 || x === 19 ? RAMPS.gold[4] : shade(RAMPS.violet, 0.74 - ((x - 4) / 16) * 0.4))
  }
  for (const [dx, dy] of [[0, -3], [0, -2], [-1, -1], [0, -1], [1, -1], [-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [3, 0], [-1, 1], [0, 1], [1, 1], [-2, 2], [2, 2]]) put(art, 12 + dx, 11 + dy, RAMPS.gold[4])
  return finish(art)
}

function keepsake(): Sprite {
  const art = canvas()
  for (let y = 9; y < 20; y += 1) for (let x = 2; x < 22; x += 1) put(art, x, y, shade(RAMPS.teak, 0.86 - (x / 22) * 0.3 - (y > 17 ? 0.2 : 0)))
  for (let y = 4; y < 9; y += 1) for (let x = 3; x < 21; x += 1) put(art, x, y, shade(RAMPS.teak, 1 - (y - 4) * 0.08 - (x / 22) * 0.2))
  rect(art, 2, 9, 20, 1, RAMPS.gold[2]); rect(art, 10, 8, 4, 5, RAMPS.gold[4]); rect(art, 11, 10, 2, 2, RAMPS.black[0])
  for (const x of [5, 16]) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]]) put(art, x + dx, 13 + dy, RAMPS.gold[4])
  return finish(art)
}

function parcel(ramp: Ramp): Sprite {
  const art = canvas()
  for (let y = 7; y < 21; y += 1) for (let x = 3; x < 21; x += 1) put(art, x, y, shade(ramp, 0.8 - ((x - 3) / 18) * 0.4))
  rect(art, 10, 7, 4, 14, RAMPS.gold[4]); rect(art, 3, 12, 18, 3, RAMPS.gold[3])
  disc(art, 9, 5, 2.6, 2, RAMPS.gold[4]); disc(art, 14, 5, 2.6, 2, RAMPS.gold[3])
  return finish(art)
}

const ITEMS: Record<string, () => Sprite> = {
  'warm-loaf': loaf, 'herbal-tea-tin': teaTin, 'painted-mug': cup, 'paper-lantern': lanternIcon, 'woven-basket': basket,
  'spice-jar-set': spices, 'brass-watering-can': wateringCan, 'festival-banner': bannerIcon, 'artisan-keepsake': keepsake,
}
const CATEGORIES: Record<string, Ramp> = { food: RAMPS.orange, craft: RAMPS.teal, decor: RAMPS.violet, tool: RAMPS.silver, gift: RAMPS.red, key_item: RAMPS.gold }

export const itemIcon = (id: string, category: string): Sprite => (ITEMS[id] ?? (() => parcel(CATEGORIES[category] ?? RAMPS.cream)))()

/** A coin turning in the light; six frames make one turn. */
export function coin(frame: number): Sprite {
  const art = sprite(16, 16)
  const width = [6, 5, 2.6, 1, 2.6, 5][frame % 6]
  disc(art, 7.5, 7.5, width, 6, RAMPS.gold[1])
  disc(art, 7.5, 7.5, Math.max(0.6, width - 0.8), 5.2, RAMPS.gold[3])
  if (width > 2) { disc(art, 7.5 - width * 0.2, 6.6, width * 0.6, 3.6, RAMPS.gold[4]); rect(art, 7, 5, 1, 5, RAMPS.gold[2]); put(art, Math.round(7.5 - width * 0.5), 4, RAMPS.gold[5]); put(art, Math.round(7.5 - width * 0.5), 5, RAMPS.gold[5]) }
  return finish(art)
}

/** A drop of dew, from full to a glint as it turns in the light. */
export function dewdrop(frame: number): Sprite {
  const art = fromRows(['....o....', '...oAo...', '...oAo...', '..oAABo..', '.oAWABBo.', '.oAWABBo.', '.oAABBCo.', '..oBCCo..', '...ooo...'], {
    o: RAMPS.dew[0], A: RAMPS.dew[3], B: RAMPS.dew[2], C: RAMPS.dew[1], W: RAMPS.dew[5],
  })
  if (frame % 6 > 3) put(art, 5, 3, RAMPS.dew[5])
  return art
}
