import { hash2 } from '@domain/noise'
import { findRoute } from '@domain/route'
import { toCanvas } from '@art/canvas'
import { PERSON, WALK_FRAMES, person, skelly, type Facing } from '@art/people'
import type { Sprite } from '@art/pixels'
import { climbers, hushed, overlay } from '@art/thorns'
import type { PersonLook } from '@contracts'
import { sightSmall, type Sight } from '../sights'
import type { Folk } from './folk'
import { larger } from './kit'
import { thing, type Thing } from './props'
import { LINE, Scene, T, shadeOf, stands, type Actor, type Bush, type Disc, type Light, type Standing } from './scene'
import type { Made } from './zone'

/** Throwaway: a piece of land somebody is walking around in, with the people in it. */
export interface Someone { folk: Folk; name: string; look: PersonLook; seed: number; x: number; y: number; understood: boolean; /** What was answered, once something was. */ answer: number | null; hop: number; art: Record<Facing, HTMLCanvasElement[]>; has: { thing: Thing; frames: HTMLCanvasElement[]; pale: HTMLCanvasElement; x: number; y: number } | null }
export interface Walker { x: number; y: number; face: Facing; left: boolean; step: number; way: { x: number; y: number }[]; to: Someone | null }
export const BONES = Object.fromEntries((['down', 'up', 'side'] as const).map(f => [f, Array.from({ length: WALK_FRAMES }, (_, n) => toCanvas(skelly(f, n)))])) as Record<Facing, HTMLCanvasElement[]>
export const bodyOf = (look: PersonLook) => Object.fromEntries((['down', 'up', 'side'] as const).map(f => [f, Array.from({ length: WALK_FRAMES }, (_, n) => toCanvas(person(look, f, n)))])) as Record<Facing, HTMLCanvasElement[]>
export function drawBody(paper: CanvasRenderingContext2D, art: HTMLCanvasElement, x: number, y: number, left: boolean, whole = 1): void { const h = Math.round(art.height * whole); if (!left) { paper.drawImage(art, 0, 0, art.width, h, x - PERSON.anchorX, y - PERSON.anchorY + art.height - h, art.width, h); return } paper.save(); paper.translate(x * 2, 0); paper.scale(-1, 1); paper.drawImage(art, 0, 0, art.width, h, x - PERSON.anchorX, y - PERSON.anchorY + art.height - h, art.width, h); paper.restore() }
/** One step along a way or with the keys. Says whether somebody has just got to where they were going. */
export function walk(hero: Walker, keys: { x: number; y: number }, speed: number, dt: number, open: (x: number, y: number) => boolean): boolean {
  let mx = 0, my = 0, there = false
  if (keys.x || keys.y) { hero.way = []; hero.to = null; const n = Math.hypot(keys.x, keys.y); mx = keys.x / n * speed * dt; my = keys.y / n * speed * dt; if (!open(hero.x + mx, hero.y)) mx = 0; if (!open(hero.x + mx, hero.y + my)) my = 0 }
  else if (hero.way.length) { let rest = speed * dt; while (rest > 0 && hero.way.length) { const [next] = hero.way, away = Math.hypot(next.x - hero.x - mx, next.y - hero.y - my); if (away <= rest) { mx = next.x - hero.x; my = next.y - hero.y; rest -= away; hero.way.shift() } else { mx += (next.x - hero.x - mx) / away * rest; my += (next.y - hero.y - my) / away * rest; rest = 0 } } there = !hero.way.length }
  if (!mx && !my) { hero.step = 0; return there }
  hero.x += mx; hero.y += my; hero.step += dt * 7; if (Math.abs(mx) > Math.abs(my) * .9) { hero.face = 'side'; hero.left = mx < 0 } else hero.face = my < 0 ? 'up' : 'down'; return there
}

const NEAR = 5.4
/** What the brambles have climbed. */
const grownOver = (art: Sprite, seed: number) => toCanvas(overlay(hushed(art), climbers(art, seed)))
export class Ground {
  readonly scene: Scene; readonly people: Someone[]; readonly hero: Walker; private readonly blocked: Uint8Array; private discs: (Disc & { goal: number })[]; private readonly light: Light = { power: 1, flare: 0, dry: 0 }; private wave = -1; readonly arrived: { x: number; y: number }
  constructor(readonly made: Made, cast: { folk: Folk; name: string; look: PersonLook; seed: number; answer: number | null }[], private free: boolean, icon: string | null) {
    const { w, h } = made; this.blocked = made.blocked.slice()
    const at = made.arrival, things: (Bush | Standing)[] = made.items.map(i => { const s = stands([...i.frames], i.x, i.y, i.anchor.x, i.anchor.y, i.shade, i.frames.length > 1 ? 5 : 0); if (i.key.startsWith('plot-')) s.pale = grownOver(i.frames[0], i.x); return s })
    const fronts = made.items.filter(i => i.key.startsWith('plot-') && i.shade > 0).map(i => ({ x: i.x, y: i.y, half: 46 }))
    // A sight stands beside whoever belongs to it, on the side with more room.
    if (icon && icon !== 'flag') { const art = larger(sightSmall(icon as Sight), 2), who = made.posts[0] ?? made.middle, half = Math.ceil(art.width / 2 / T), room = (side: number) => { let n = 0; for (let e = 1; e <= half * 2 + 1; e++) for (let d = -2; d <= 0; d++) { const X = who.x + side * e, Y = who.y + d; if (X < 1 || Y < 1 || X >= w - 1 || made.wet[Y * w + X] || made.ground[Y * w + X] === 'cliff') n-- } return n }, away = Math.sign(who.x - made.middle.x) || 1, x = (who.x + .5 + (room(-away) > room(away) ? -away : away) * (half + 1.2)) * T, y = (who.y + .4) * T; for (let k = things.length - 1; k >= 0; k--) { const t = things[k]; if (Math.abs(t.x - x) < art.width / 2 + 26 && t.y > y - 40 && t.y < y + 60) things.splice(k, 1) } const s = stands(art, x, y, art.width >> 1, art.height - 4, Math.round(art.width * .9)); s.pale = grownOver(art, Math.round(x)); things.push(s); fronts.push({ x, y, half: art.width / 2 }); for (let tx = Math.floor((x - art.width / 2 + 8) / T); tx <= Math.floor((x + art.width / 2 - 8) / T); tx++) for (const ty of [who.y - 1, who.y]) if (tx >= 0 && tx < w && ty >= 0) this.blocked[ty * w + tx] = 1 }
    this.people = cast.slice(0, made.posts.length).map((c, i) => {
      const post = made.posts[i], x = post.x * T + 8, y = post.y * T + 11, kind = thing(c.folk.prop, c.seed), full = (d: number) => { let n = 0; for (let e = 1; e <= (kind?.wide ?? 1) + 1; e++) { const X = post.x + d * e; if (X < 0 || X >= w || made.blocked[post.y * w + X]) n++ } return n }, side = full(1) <= full(-1) ? 1 : -1; this.blocked[post.y * w + post.x] = 1
      const has = kind ? { thing: kind, frames: kind.frames.map(f => toCanvas(f)), pale: toCanvas(hushed(kind.frames[0])), x: x + side * (13 + kind.wide * 7), y: y - 3 } : null; if (has) for (let e = 1; e <= has.thing.wide; e++) if (post.x + side * e < w && post.x + side * e >= 0) this.blocked[post.y * w + post.x + side * e] = 1
      return { ...c, understood: free || c.answer !== null, x, y, hop: 0, art: bodyOf(c.look), has }
    })
    // Brambles wherever there is room for them, but never in front of a face.
    const pw = w * T, ph = h * T
    for (let j = 0; j * 21 < ph + 20; j++) for (let i = 0; i * 33 < pw + 30; i++) {
      const x = i * 33 + (hash2(i, j, 71) - .5) * 22 + (j % 2) * 16, y = j * 21 + (hash2(i, j, 72) - .5) * 12 + 8, tx = x / T, ty = (y - 4) / T, cell = Math.floor(Math.min(h - 1, Math.max(0, ty))) * w + Math.floor(Math.min(w - 1, Math.max(0, tx))), high = hash2(i, j, 73) > .52
      if (made.wet[cell] || made.ground[cell] === 'cliff') continue
      if (this.people.some(p => (y >= p.y - 3 && y < p.y + (high ? 58 : 32) && Math.abs(x - p.x) < (high ? 44 : 28)) || (p.has && y >= p.y - 6 && y < p.y + (high ? 52 : 26) && Math.abs(x - p.has.x) < (high ? 40 : 26)))) continue
      if (fronts.some(f => Math.abs(x - f.x) < f.half + (high ? 12 : -8) && y >= f.y - 4 && y < f.y + (high ? 62 : 20))) continue
      things.push({ kind: 'bush', x, y, tx, ty, v: Math.floor(hash2(i, j, 74) * 9000), roll: .4 + hash2(i, j, 75) * .6, thin: false, high, now: 0, want: 0, g: 0 })
    }
    this.scene = new Scene({ w, h, live: made.live, pale: made.pale, wet: made.wet, rag: made.rag, things, tall: 8, edge: { thorns: -.8, hedge: 1.5 } })
    this.arrived = { x: at.x * T + 8, y: Math.min(h * T - 6, at.y * T + 11) }; this.hero = { ...this.arrived, face: 'up', left: false, step: 0, way: [], to: null }
    this.discs = [{ x: at.x + .5, y: at.y + .5, r: 6.5, goal: 6.5, ring: 0 }, ...this.people.map(p => ({ x: p.x / T, y: p.y / T, r: p.understood ? 8.5 : 0, goal: p.understood ? 8.5 : 0, ring: 0 }))]
    if (free || this.people.every(p => p.understood)) for (const d of this.discs) d.goal = d.r = 60; this.lay(true)
  }
  private lay(quick = false): void { this.scene.lay(this.discs, [this.light], quick) }
  readonly open = (px: number, py: number): boolean => { const { w, h } = this.made, x = Math.floor(px / T), y = Math.floor((py - 1) / T); return x >= 0 && y >= 0 && x < w && y < h && !this.blocked[y * w + x] && this.scene.at(px / T, (py - 3) / T) > LINE + .2 }
  /** Walks to a spot, or as close to it as one gets. */
  goTo(px: number, py: number, to: Someone | null = null): boolean {
    const { w, h } = this.made, { hero } = this, from = { x: Math.floor(hero.x / T), y: Math.floor((hero.y - 1) / T) }, can = (x: number, y: number) => (x === from.x && y === from.y) || this.open(x * T + 8, y * T + 11), seen = new Uint8Array(w * h), list = [from]; seen[from.y * w + from.x] = 1; let best = from, least = Infinity
    for (let i = 0; i < list.length; i++) { const q = list[i], d = Math.hypot(q.x * T + 8 - px, (q.y * T + 11 - py) * (to ? 1.25 : 1)); if (d < least) { least = d; best = q } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = q.x + dx, y = q.y + dy; if (x >= 0 && y >= 0 && x < w && y < h && !seen[y * w + x] && can(x, y)) { seen[y * w + x] = 1; list.push({ x, y }) } } }
    const way = findRoute(w, h, from, best, (x, y) => can(x, y) ? this.made.ground[y * w + x] === 'path' ? .8 : 1 : Infinity); hero.way = (way ?? []).slice(1).map(s => ({ x: s.x * T + 8, y: s.y * T + 11 })); hero.to = to; return hero.way.length > 0
  }
  /** Whoever can be talked to from here. Calling across the last few thorns is fine, and nobody is ever out of reach. */
  near(): Someone | null { const list = this.people.map(p => ({ p, d: Math.hypot(p.x - this.hero.x, p.y - this.hero.y) / T })).sort((a, b) => a.d - b.d); return list[0] && list[0].d < NEAR ? list[0].p : null }
  understand(p: Someone, answer: number): void { p.understood = true; p.answer = answer; p.hop = 1; this.light.flare = 1; const n = this.people.indexOf(p) + 1; this.discs[n].goal = Math.max(this.discs[n].goal, 8.5); if (this.people.every(o => o.understood)) for (const d of this.discs) if (d.goal > 0) d.goal = 60 }
  tick(dt: number, clock: number, keys: { x: number; y: number }): boolean {
    let moving = false; for (const d of this.discs) if (Math.abs(d.goal - d.r) > .01) { moving = true; d.r = Math.min(d.goal, d.r + dt * (d.goal > 20 ? 15 : 7)) }
    this.light.flare = Math.max(0, this.light.flare - dt * .7); if (moving) this.lay(); this.scene.tick(dt); for (const p of this.people) p.hop = Math.max(0, p.hop - dt * .9)
    const { waves, live, pale } = this.made, now = Math.floor(clock * 3.2) % waves.length; if (now !== this.wave) { this.wave = now; const { at, tone } = waves[now]; for (let i = 0; i < at.length; i++) { live[at[i]] = tone[i]; pale[at[i]] = tone[i] } }
    return walk(this.hero, keys, 92, dt, this.open)
  }
  actors(clock: number): Actor[] {
    const list: Actor[] = [{ y: this.hero.y, draw: (paper, cx, cy) => { const { hero } = this, s = shadeOf(12), x = Math.round(hero.x - cx), y = Math.round(hero.y - cy); paper.drawImage(s, x - 5, y - 3); drawBody(paper, BONES[hero.face][hero.step ? Math.floor(hero.step) % 4 : 0], x, y, hero.left && hero.face === 'side') } }]
    for (const p of this.people) {
      const seen = this.scene.at(p.x / T, p.y / T) > LINE
      if (p.has) { const { has } = p; list.push({ y: has.y, draw: (paper, cx, cy) => { const x = Math.round(has.x - cx), y = Math.round(has.y - cy), s = shadeOf(Math.max(10, has.thing.wide * 15)); paper.drawImage(s, x - (s.width >> 1) + 2, y - (s.height >> 1)); paper.drawImage(seen ? has.frames[Math.floor(clock * 5) % has.frames.length] : has.pale, x - has.thing.ax, y - has.thing.ay) } }) }
      list.push({ y: p.y, draw: (paper, cx, cy) => {
        const dx = this.hero.x - p.x, dy = this.hero.y - p.y, close = Math.hypot(dx, dy) < 6.5 * T, face: Facing = close ? Math.abs(dx) > Math.abs(dy) ? 'side' : dy < 0 ? 'up' : 'down' : 'down', up = p.hop > 0 ? Math.abs(Math.sin(p.hop * Math.PI * 3)) * 7 : 0, x = Math.round(p.x - cx), y = Math.round(p.y - cy), s = shadeOf(12)
        paper.drawImage(s, x - 5, y - 3); drawBody(paper, p.art[face][!p.understood && Math.floor(clock * 1.6 + p.seed) % 5 === 0 ? 1 : 0], x, y - Math.round(up), face === 'side' && dx < 0)
      } })
    }
    return list
  }
}
export type { Sprite }
