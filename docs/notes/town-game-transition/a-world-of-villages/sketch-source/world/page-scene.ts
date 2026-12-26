import { hash2, noise2 } from '@domain/noise'
import { RAMPS, mix } from '@art/palette'
import { plant } from '@art/flora'
import type { Sprite } from '@art/pixels'
import { ornamentArt } from '@globe/ornaments'
import { twice } from '../sights'
import { DEG, KINDS, KM, RAD, type Kind } from './earth'
import { GROUND, PH, PW, type Page } from './page'
import { Scene, T, stands, type Bush, type Standing } from './scene'

/** Throwaway: what stands on a page of the map. Every tile decides for itself, out of its own number, so that it stands there on every page. */
type Kit = { art: Sprite; ax: number; ay: number }
const grown = (kind: Parameters<typeof plant>[0], size: number, snowy = false): Kit[] => [0, 1, 2, 3].map(v => { const art = plant(kind, 40 + v * 17 + kind.length, size, snowy); return { art, ax: art.width >> 1, ay: art.height - 2 } })
const PLANTS = { pine: grown('pine', .55), palm: grown('palm', .55), oak: grown('oak', .55), birch: grown('birch', .55), olive: grown('olive', .55), agave: grown('agave', .55), banana: grown('banana', .55), cactus: grown('cactus', .5), snowy: grown('pine', .55, true) }
const orn = ornamentArt(), hill = (kind: 'peak' | 'crag'): Kit => { const art = twice(orn[kind][0]); return { art, ax: art.width >> 1, ay: art.height - 2 } }, PEAK = hill('peak'), CRAG = hill('crag')
const WOODS: Record<Kind, { list: (keyof typeof PLANTS)[]; grove: number; open: number }> = {
  jungle: { list: ['palm', 'oak', 'banana', 'oak'], grove: .4, open: .13 }, temperate: { list: ['oak', 'oak', 'birch', 'pine'], grove: .34, open: .08 }, taiga: { list: ['pine', 'pine', 'pine', 'birch'], grove: .42, open: .2 }, savanna: { list: ['olive', 'oak'], grove: .14, open: .04 },
  steppe: { list: ['birch'], grove: .04, open: .008 }, desert: { list: ['palm'], grove: .03, open: .008 }, tundra: { list: ['pine'], grove: .04, open: .004 }, rock: { list: ['pine'], grove: .16, open: .05 }, snowcap: { list: ['snowy'], grove: .1, open: .03 }, ice: { list: ['snowy'], grove: 0, open: 0 },
}
export function sceneOf(page: Page, places: readonly { x: number; y: number }[]): Scene {
  const { at, ground, kind, high } = page, things: (Bush | Standing)[] = [], near = new Uint8Array(PW * PH), west = at.lon > -170 && at.lon < -30
  for (const p of places) for (let y = Math.floor(p.y) - 4; y <= p.y + 3; y++) for (let x = Math.floor(p.x) - 3; x <= p.x + 3; x++) if (x >= 0 && y >= 0 && x < PW && y < PH) { const d = Math.hypot(x + .5 - p.x, y + .9 - p.y); if (d < 2.6) near[y * PW + x] = Math.max(near[y * PW + x], d < 1.9 ? 2 : 1) }
  const trail = (x: number, y: number) => x >= 0 && y >= 0 && x < PW && y < PH && ground[y * PW + x] === GROUND.trail
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const n = y * PW + x; if (ground[n] === GROUND.sea) continue
    const X = x + at.from, Y = y + at.row * 777, c = hash2(X, Y, 61), px = (x + .5) * T + (hash2(X, Y, 51) - .5) * 9, py = (y + 1) * T + (hash2(X, Y, 52) - .5) * 7, up = high[n] / 100
    things.push({ kind: 'bush', x: px, y: py + 4, tx: x + .5, ty: y + .8, v: Math.floor(c * 9000), roll: hash2(X, Y, 62), thin: trail(x, y) || near[n] > 1, high: false, now: 0, want: 0, g: 0 })
    if (ground[n] !== GROUND.land || near[n] || trail(x, y) || trail(x + 1, y) || trail(x - 1, y) || trail(x, y + 1) || trail(x, y - 1)) continue
    const woods = WOODS[KINDS[kind[n]]], grove = noise2(X / 6, Y / 6, 60)
    if (up > .46 && c < .4) { const k = up > .7 ? PEAK : CRAG; things.push(stands(k.art, px, py, k.ax, k.ay, 20)) }
    else if (c < (grove > .55 ? woods.grove : woods.open)) { const list = west && KINDS[kind[n]] === 'desert' ? ['cactus', 'cactus', 'agave'] as const : west && KINDS[kind[n]] === 'savanna' ? [...woods.list, 'agave'] as const : woods.list, k = PLANTS[list[Math.floor(hash2(X, Y, 63) * list.length)]][Math.floor(hash2(X, Y, 64) * 4)]; things.push(stands(k.art, px, py, k.ax, k.ay, 13)) }
  }
  const cos = Math.cos(at.lat * RAD), squeeze = Float32Array.from({ length: PH * 2 + 1 }, (_, j) => Math.max(.02, Math.cos(Math.max(-89, Math.min(89, at.lat - (j / 2 - PH / 2) * KM / DEG)) * RAD)) / cos)
  void RAMPS; void mix
  return new Scene({ w: PW, h: PH, live: page.live, pale: page.pale, wet: Uint8Array.from(ground, g => g === GROUND.sea ? 1 : 0), rag: page.rag, squeeze, things, tall: 4 })
}
