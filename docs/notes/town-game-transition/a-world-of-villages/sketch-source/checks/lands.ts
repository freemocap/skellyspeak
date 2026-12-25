import { crop, sprite, stamp, type Sprite } from '@art/pixels'
import { CLEAR, mix } from '@art/palette'
import { groundShadow } from '@art/furniture'
import { person } from '@art/people'
import { makeZone, type Ask } from '../world/zone'
import { thing } from '../world/props'
import { WILD } from '../world/folk'
import { lookOf } from '../world/names'
const plain: Omit<Ask, 'seed' | 'kind'> = { high: .1, sea: null, river: 0, west: true, village: null, people: 3 }
export default (from = '0', count = '6') => {
  const asks: Ask[] = [
    { ...plain, seed: 11, kind: 'jungle', river: 4 }, { ...plain, seed: 12, kind: 'jungle', sea: { dx: .3, dy: .95, near: .5 } }, { ...plain, seed: 13, kind: 'rock', high: .6 },
    { ...plain, seed: 14, kind: 'desert' }, { ...plain, seed: 15, kind: 'taiga', river: 6 }, { ...plain, seed: 16, kind: 'snowcap', high: .8 },
    { ...plain, seed: 17, kind: 'savanna' }, { ...plain, seed: 18, kind: 'temperate' }, { ...plain, seed: 19, kind: 'temperate', sea: { dx: 1, dy: .1, near: .4 } },
    { ...plain, seed: 20, kind: 'jungle', high: .5, river: 2 }, { ...plain, seed: 21, kind: 'steppe' }, { ...plain, seed: 22, kind: 'savanna', village: ['shop', 'home', 'cafe'] },
  ].slice(+from, +from + +count) as Ask[]
  const w = 896, h = 640, sheet = sprite((w + 8) * 3, (h + 8) * Math.ceil(asks.length / 3))
  asks.forEach((ask, n) => {
    const t = performance.now(), work = makeZone(ask); let s = work.next(); while (!s.done) s = work.next(); const z = s.value, land: Sprite = { width: z.w * 16, height: z.h * 16, data: z.live }
    const stands: { y: number; art: Sprite; x: number; ax: number; ay: number; shade: number }[] = z.items.map(i => ({ y: i.y, art: i.frames[0], x: i.x, ax: i.anchor.x, ay: i.anchor.y, shade: i.shade }))
    z.posts.forEach((p, k) => { const f = WILD[(n * 5 + k * 7) % WILD.length], x = p.x * 16 + 8, y = p.y * 16 + 11; stands.push({ y, art: person(lookOf(n * 9 + k), 'down', 0), x, ax: 10, ay: 28, shade: 12 }); const o = thing(f.prop, ask.seed + k); if (o && !ask.village) stands.push({ y: y - 2, art: o.frames[0], x: x + 14 + o.wide * 8, ax: o.ax, ay: o.ay, shade: o.wide * 14 }) })
    stands.sort((a, b) => a.y - b.y)
    for (const i of stands) if (i.shade > 0) { const g = groundShadow(i.shade, Math.round(i.shade * .3) + 2), left = Math.round(i.x) - (g.width >> 1) + 3, top = Math.round(i.y) - (g.height >> 1); for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) { const tone = g.data[y * g.width + x], X = left + x, Y = top + y; if (tone !== CLEAR && X >= 0 && Y >= 0 && X < land.width && Y < land.height) land.data[Y * land.width + X] = mix(land.data[Y * land.width + X], (tone | 0xff000000) >>> 0, (tone >>> 24) / 255) } }
    for (const i of stands) stamp(land, i.art, Math.round(i.x - i.ax), Math.round(i.y - i.ay))
    console.log(ask.kind, ask.village ? 'village' : '', z.w, z.h, z.posts.length, 'people', z.items.length, 'things', Math.round(performance.now() - t), 'ms'); stamp(sheet, land, (n % 3) * (w + 8), Math.floor(n / 3) * (h + 8))
  })
  void crop; return { [`zones-${from}`]: { art: sheet } }
}
