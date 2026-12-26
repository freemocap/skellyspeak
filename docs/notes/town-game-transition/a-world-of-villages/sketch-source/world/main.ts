import { hash2, seedFrom } from '@domain/noise'
import { findRoute } from '@domain/route'
import { toCanvas } from '@art/canvas'
import { portrait } from '@art/portraits'
import { SIGHTS_HERE, VILLAGES } from '../central-america'
import { BEATS } from './beats'
import { DEG, EARTH, GH, GW, KINDS, KM, RAD, cellAt, kmTo, turned, unpackGlobe, v3, type At } from './earth'
import { ELSEWHERE } from './elsewhere'
import { VILLAGERS, WILD, type Folk, type Land } from './folk'
import { GlobeView, atSpot, seenAt } from './globe-view'
import { BONES, Ground, drawBody, walk, type Someone, type Walker } from './ground'
import { ASKING, BOAT, MARKS, looksOf } from './kit'
import { REACH, World, toward, wayTo, type Place, type Spot } from './model'
import { lookOf, nameFor } from './names'
import { GROUND, PH, PW, offPage, onPage, pageAt, pageNear, type Page, type PageAt } from './page'
import { sceneOf } from './page-scene'
import { LINE, Stage, T, shadeOf, type Actor, type Light, type Scene } from './scene'
import { settle } from './settle'
import { nameless, taleOf } from './tales'
import { heardAt, reachOf } from './tongues'
import { workshop, type Done, type Job } from './work'
import type { Ask, Made } from './zone'

/** Throwaway sketch: from the whole globe down to one person in the thorns, without a seam. It shares the game's art, and nothing else. */
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, query = new URLSearchParams(location.search), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const KEPT = 'babel-brambles-sketch-2', ROUND = EARTH / KM, soft = (t: number) => t * t * (3 - 2 * t)

async function start(): Promise<void> {
  const packed = Uint8Array.from(atob($('globe').textContent!.trim()), c => c.charCodeAt(0)), bytes = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), globe = unpackGlobe(bytes)
  const here: Place[] = [...VILLAGES, ...SIGHTS_HERE].map(p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, village: !p.icon, icon: p.icon ?? null, known: p.known, who: p.who, gives: p.gives, landing: false })), taken = [...here, ...ELSEWHERE]
  const world = new World([...taken, ...settle(globe, taken).map(f => ({ ...f, name: '', village: !f.icon, known: '', who: '', gives: '', landing: false }))])
  const folkBy = new Map([...WILD, ...VILLAGERS, ...BEATS].map(f => [f.id, f])), landAt = (at: At) => globe.ground[cellAt(at.lat, at.lon)] > 0

  // --- Helpers that make land while the screen goes on ----------------------------------------------------------
  let jobs = 0; const waiting = new Map<number, (done: Done) => void>()
  function helper(): (job: { page: [number, number] } | { zone: Ask }) => Promise<Done> {
    const take = (done: Done) => { waiting.get(done.id)?.(done); waiting.delete(done.id) }, places = world.spots.map(s => ({ lat: s.place.lat, lon: s.place.lon })); let send: (order: Parameters<ReturnType<typeof workshop>>[0]) => void
    try { const worker = new Worker(URL.createObjectURL(new Blob([$('work').textContent!], { type: 'text/javascript' }))); worker.onmessage = e => take(e.data); send = order => worker.postMessage(order) } catch { send = workshop(take) }
    send({ globe: bytes, places }); return job => new Promise(done => { const id = ++jobs; waiting.set(id, done); send({ job: { id, ...job } as Job }) })
  }
  const askPage = helper(), askZone = helper()

  // --- What is in the middle of the screen, and how close -------------------------------------------------------
  const screen = $<HTMLCanvasElement>('view'), front = screen.getContext('2d', { alpha: false })!, globeView = new GlobeView(globe), stage = new Stage(), near = new Stage()
  let SW = 1, SH = 1, ratio = 1, fit = 1, kmin = 1, kmax = 6, clock = 0, follow = true
  const eye = { lat: 14.84, lon: -89.14, s: 1 }, hero: At & Omit<Walker, 'x' | 'y' | 'to'> & { to: Spot | null } = { lat: 14.8, lon: -88.88, face: 'down', left: false, step: 0, way: [], to: null }
  function measure(): void {
    ratio = devicePixelRatio || 1; SW = screen.width = Math.max(1, Math.round(innerWidth * ratio)); SH = screen.height = Math.max(1, Math.round(innerHeight * ratio)); fit = .43 * Math.min(SW, SH) / ROUND
    kmin = 1; while (SW / (T * kmin) > 124 || SH / (T * kmin) > 72 || SW * SH / kmin ** 2 > 1.75e6 || kmin < Math.floor(ratio * .8)) kmin++; kmax = Math.max(6, Math.round(5 * ratio))
  }
  const base = () => T * kmin, stops = () => { const list: number[] = []; for (let s = fit; s < base() * .62; s *= 2.15) list.push(s); for (let k = kmin; k <= kmax; k += k < 3 * ratio ? 1 : Math.max(1, Math.round(ratio))) list.push(T * k); return list }
  let sheet: { at: PageAt; page: Page; scene: Scene; used: number } | null = null, older: typeof sheet = null, fade = 1; const sheets = new Map<string, NonNullable<typeof sheet>>(), asked = new Set<string>()
  const flat = (e = eye) => sheet !== null && e.s > base() * .84, plane = () => sheet?.at ?? pageNear(eye.lat, eye.lon)
  const geoAt = (px: number, py: number): At | null => { const dx = (px - SW / 2) / eye.s, dy = (py - SH / 2) / eye.s; if (!flat()) return atSpot(eye, dx / ROUND, dy / ROUND); const p = plane(), c = onPage(p, eye.lat, eye.lon); return offPage(p, c.x + dx, c.y + dy) }
  const seen = (at: At): { x: number; y: number; front: number } => { if (!flat()) { const p = seenAt(eye, at); return { x: SW / 2 + p.x * ROUND * eye.s, y: SH / 2 + p.y * ROUND * eye.s, front: p.front } } const p = plane(), c = onPage(p, eye.lat, eye.lon), q = onPage(p, at.lat, at.lon); return { x: SW / 2 + (q.x - c.x) * eye.s, y: SH / 2 + (q.y - c.y) * eye.s, front: 1 } }
  /** Where the picture of a place has its foot on the screen. */
  const stood = (s: Spot): { x: number; y: number; front: number } => { if (!flat()) return seen(s.place); const p = plane(), c = onPage(p, eye.lat, eye.lon), q = place(p, s); return { x: SW / 2 + (q.x - c.x) * eye.s, y: SH / 2 + (q.y - c.y) * eye.s, front: 1 } }
  /** Moves the view until a point of the world is under a spot of the screen. */
  function pin(at: At, px: number, py: number): void { for (let i = 0; i < 3; i++) { const g = geoAt(px, py); if (!g) return; eye.lat = clamp(eye.lat + clamp(at.lat - g.lat, -20, 20), -84, 84); eye.lon = turned(eye.lon + clamp(turned(at.lon - g.lon), -40, 40)) } }

  let wish: { s: number; px: number; py: number; at: At | null } | null = null
  function zoomTo(s: number, px = SW / 2, py = SH / 2): void { flight = null; const to = clamp(s, fit, T * kmax), centered = Math.hypot(px - SW / 2, py - SH / 2) < 4; if (!centered) follow = false; wish = { s: to, px, py, at: centered ? null : geoAt(px, py) } }
  const nextStop = (way: 1 | -1): number => { const now = wish?.s ?? eye.s, list = stops(); return way > 0 ? list.find(s => s > now * 1.02) ?? list[list.length - 1] : [...list].reverse().find(s => s < now * .98) ?? list[0] }

  // --- Flying: up, over and down again --------------------------------------------------------------------------
  interface Flight { a: At; b: At; s0: number; s1: number; dip: number; sums: number[]; t: number; long: number; carry: boolean; then?: () => void }
  let flight: Flight | null = null
  function fly(to: At, s1: number, carry: boolean, then?: () => void): void {
    const a = { lat: eye.lat, lon: eye.lon }, far = kmTo(a, to) / KM, s0 = eye.s, low = clamp(Math.min(SW, SH) * .6 / Math.max(1, far), fit, Math.min(s0, s1)), dip = Math.max(0, (Math.log(s0) + Math.log(s1)) / 2 - Math.log(low)); let sum = 0; const sums = [0]
    for (let i = 1; i <= 80; i++) { const u = i / 80; sum += 1 / Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * u - dip * 4 * u * (1 - u)); sums.push(sum) } for (let i = 0; i < sums.length; i++) sums[i] /= sum || 1
    wish = null; follow = false; flight = { a, b: to, s0, s1, dip, sums, t: 0, long: far < .5 && Math.abs(Math.log(s1 / s0)) < .05 ? .01 : clamp(.75 + dip * .42 + Math.abs(Math.log(s1 / s0)) * .16 + Math.min(.5, far / 200), .6, 3.6), carry, then }; if (s1 > base() * .6) want(pageNear(to.lat, to.lon)); if (carry) { hero.way = []; hero.to = null }
  }
  const slerp = (a: At, b: At, t: number): At => { const p = v3(a.lat, a.lon), q = v3(b.lat, b.lon), w = Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1)); if (w < 1e-5) return b; const x = Math.sin((1 - t) * w) / Math.sin(w), y = Math.sin(t * w) / Math.sin(w), r = [0, 1, 2].map(i => p[i] * x + q[i] * y); return { lat: Math.asin(clamp(r[1], -1, 1)) / RAD, lon: Math.atan2(r[2], r[0]) / RAD } }

  // --- Pages of the map -----------------------------------------------------------------------------------------
  function want(at: PageAt): void {
    if (sheets.has(at.key) || asked.has(at.key)) return; asked.add(at.key)
    void askPage({ page: [at.row, at.col] }).then(done => {
      asked.delete(at.key); if (!('page' in done)) { if (!('late' in done)) console.error('failed' in done ? done.failed : done); return }
      const { page } = done, scene = sceneOf(page, world.near(at, 1700).map(s => onPage(at, s.place.lat, s.place.lon)).map(p => ({ x: Math.floor(p.x) + .5, y: Math.floor(p.y) + 1 })))
      sheets.set(at.key, { at, page, scene, used: performance.now() }); if (sheets.size > 3) { const old = [...sheets.values()].filter(s => s !== sheet && s !== older && s.at.key !== at.key).sort((a, b) => a.used - b.used)[0]; if (old) sheets.delete(old.at.key) }
      layOn(sheets.get(at.key)!, true)
    })
  }
  function turnPages(): void {
    if (eye.s < base() * .3 && !flight) return; const at = pageNear(eye.lat, eye.lon), on = sheet && onPage(sheet.at, eye.lat, eye.lon), inside = on && Math.abs(on.x - PW / 2) < 24 && Math.abs(on.y - PH / 2) < 33
    if (sheet && (sheet.at.key === at.key || inside)) { sheet.used = performance.now(); return } if (eye.s > base() * .3) want(at)
    const next = sheets.get(at.key); if (next) { older = sheet && on && on.x > 0 && on.y > 0 && on.x < PW && on.y < PH && eye.s > base() * .7 ? sheet : null; fade = older ? 0 : 1; sheet = next; next.used = performance.now(); layOn(next, true) } else if (on && (on.x < 0 || on.y < 0 || on.x > PW || on.y > PH)) sheet = null
  }

  // --- The rings, on every map ----------------------------------------------------------------------------------
  let visible: { s: Spot; as: 'free' | 'caught' | 'told' | 'landing' }[] = []; const knots = new Map<Spot, number>()
  const lights = (): Light[] => world.rings.map(r => ({ power: world.fresh(r), flare: r.flare, dry: clamp(Math.floor((.7 - world.fresh(r)) / .7 * 4), 0, 3) }))
  const place = (at: PageAt, s: Spot) => { const p = onPage(at, s.place.lat, s.place.lon); return { x: Math.floor(p.x) + .5, y: Math.floor(p.y) + 1 } }
  function layOn(on: NonNullable<typeof sheet>, quick = false): void { const list = world.spots.filter(s => s.r > 0 || s.goal > 0).map(s => ({ ...place(on.at, s), r: s.r, ring: Math.max(0, world.rings.indexOf(s.ring!)) })).filter(d => d.x > -24 && d.y > -24 && d.x < PW + 24 && d.y < PH + 24); for (const { s, as } of visible) if (as === 'free' && s.camp !== null) { const p = place(on.at, s); if (p.x > 0 && p.y > 0 && p.x < PW && p.y < PH) on.scene.clear(p.x, p.y, 1.7) } on.scene.lay(list, lights(), quick) }
  function layGlobe(): void { globeView.lay(world.spots.filter(s => s.r > 0).map(s => ({ lat: s.place.lat, lon: s.place.lon, r: s.r, power: world.fresh(s.ring), flare: s.ring?.flare ?? 0 }))) }
  function changed(quick = false): void {
    if (quick) { for (const s of world.spots) { s.r = s.goal } knots.clear() }
    const now = new Map<Spot, typeof visible[number]['as']>(); for (const s of world.spots) if (s.free || (s.camp !== null && s.goal > 0)) now.set(s, 'free'); else if (s.goal > 0) now.set(s, 'caught')
    for (const h of world.holding) for (const s of world.near(h.place, (h.goal + 3.4) * KM)) if (!now.has(s) && s.camp === null && world.seen(s)) now.set(s, 'caught')
    for (const s of world.spots) if (!now.has(s)) { if (s.told || s.lost) now.set(s, 'told'); else if (s.place.landing) now.set(s, 'landing') }
    visible = [...now].map(([s, as]) => ({ s, as })); if (sheet) layOn(sheet, quick); layGlobe(); status(); save()
  }
  const save = () => { try { localStorage.setItem(KEPT, JSON.stringify({ world: world.save(), hero: { lat: hero.lat, lon: hero.lon } })) } catch { /* a page that may not keep anything */ } }

  // --- Walking on the map ---------------------------------------------------------------------------------------
  const held = new Set<string>(), keys = () => ({ x: (held.has('ArrowRight') || held.has('d') ? 1 : 0) - (held.has('ArrowLeft') || held.has('a') ? 1 : 0), y: (held.has('ArrowDown') || held.has('s') ? 1 : 0) - (held.has('ArrowUp') || held.has('w') ? 1 : 0) })
  const openTile = (x: number, y: number) => { if (!sheet || x < 0 || y < 0 || x >= PW || y >= PH) return false; return sheet.scene.at(x + .5, y + .5) > (sheet.page.ground[y * PW + x] === GROUND.sea ? -7 : -.15) }
  const heroOn = () => { const p = onPage(sheet!.at, hero.lat, hero.lon); return { x: p.x * T, y: p.y * T } }
  function walkTo(at: At, to: Spot | null): boolean {
    if (!sheet) return false; const h = heroOn(), from = { x: Math.floor(h.x / T), y: Math.floor((h.y - 1) / T) }, p = onPage(sheet.at, at.lat, at.lon), goal = { x: Math.floor(p.x), y: Math.floor(p.y) }; if (from.x < 0 || from.y < 0 || from.x >= PW || from.y >= PH || goal.x < 0 || goal.y < 0 || goal.x >= PW || goal.y >= PH || !openTile(goal.x, goal.y)) return false
    const { ground } = sheet.page, way = findRoute(PW, PH, from, goal, (a, b) => (a === from.x && b === from.y) || openTile(a, b) ? ground[b * PW + a] === GROUND.trail ? .7 : ground[b * PW + a] === GROUND.sea ? 1.5 : 1 : Infinity); if (!way) return false
    hero.way = way.slice(1).map(s => ({ x: (s.x + .5) * T, y: (s.y + .8) * T })); hero.to = to; follow = true; flight = null; return true
  }
  function stepOnMap(dt: number): void {
    if (!sheet || flight || eye.s < base() * .7) return; const k = keys(), p = heroOn(); if ((k.x || k.y) && !follow) { follow = true } if (!k.x && !k.y && !hero.way.length) { hero.step = 0; return }
    const w: Walker = { x: p.x, y: p.y, face: hero.face, left: hero.left, step: hero.step, way: hero.way, to: null }, there = walk(w, k, 132, dt, (x, y) => openTile(Math.floor(x / T), Math.floor((y - 1) / T))), at = offPage(sheet.at, w.x / T, w.y / T); if (k.x || k.y) hero.to = null
    Object.assign(hero, { lat: at.lat, lon: at.lon, face: w.face, left: w.left, step: w.step, way: w.way }); if (there) { if (hero.to) { show(hero.to); hero.to = null } save() }
  }

  // --- Going in: land that is made when somebody gets there -----------------------------------------------------
  interface Visit { spot: Spot | null; at: At; ground: Ground; k: number; cam: { x: number; y: number }; look: { x: number; y: number } | null; back: { eye: typeof eye; hero: At }; talk: Someone | null; marks: number; grew: boolean; free: boolean; title: string; /** Has been away from the edge, so that coming back to it means leaving. */ inner: boolean }
  let visit: Visit | null = null, iris: { t: number; shut: boolean; x: number; y: number; then: (() => void) | null; hold: boolean } | null = null, busy = false
  const kNear = () => Math.max(2, Math.ceil(ratio * 1.4))
  function terrain(at: At, seed: number, village: string[] | null, people: number): Ask {
    const n = cellAt(at.lat, at.lon), cells: { n: number; dx: number; dy: number }[] = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const m = n + dy * GW + dx; if (m >= 0 && m < GW * GH) cells.push({ n: m, dx, dy }) }
    const land = cells.filter(c => globe.ground[c.n]).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0]?.n ?? n, wet = cells.filter(c => !globe.ground[c.n] && Math.hypot(c.dx, c.dy) < 2.3), sx = wet.reduce((v, c) => v + c.dx / (c.dx ** 2 + c.dy ** 2 || 1), 0), sy = wet.reduce((v, c) => v + c.dy / (c.dx ** 2 + c.dy ** 2 || 1), 0), long = Math.hypot(sx, sy), river = Math.max(0, ...cells.filter(c => Math.abs(c.dx) + Math.abs(c.dy) < 2).map(c => globe.river[c.n])), relief = globe.relief[land] / 255
    return { seed, kind: KINDS[Math.max(0, globe.ground[land] - 1)], high: clamp((relief - .3) / .7, 0, 1), sea: wet.length > 1 && long > .3 ? { dx: sx / long, dy: sy / long, near: clamp(Math.min(...wet.map(c => Math.hypot(c.dx, c.dy))) - 1, 0, 1) } : null, river, west: at.lon > -170 && at.lon < -30, village, people }
  }
  function castFor(s: Spot | null, ask: Ask, seed: number): string[] {
    if (s?.cast.length && s.cast.every(id => folkBy.has(id))) return s.cast; const met = new Map<string, number>(); for (const o of world.spots) for (const id of o.cast) met.set(id, (met.get(id) ?? 0) + 1)
    const lands = new Set<Land>([...ask.sea ? ['coast' as const] : [], ...ask.river ? ['river' as const] : [], ...ask.high > .3 ? ['mountain' as const] : [], ...(({ jungle: ['forest'], taiga: ['forest', 'snow'], temperate: ['forest', 'plain'], steppe: ['plain'], savanna: ['plain'], desert: ['desert'], ice: ['snow'], snowcap: ['snow', 'mountain'], tundra: ['snow', 'plain'], rock: ['mountain'] }) as Record<string, Land[]>)[ask.kind]])
    const from = (list: readonly Folk[], n: number) => [...list].filter(f => f.in === 'any' || f.in.some(l => lands.has(l))).sort((a, b) => (met.get(a.id) ?? 0) - (met.get(b.id) ?? 0) || (a.in === 'any' ? 1 : 0) - (b.in === 'any' ? 1 : 0) || hash2(seed, seedFrom(a.id) % 9973, 7) - hash2(seed, seedFrom(b.id) % 9973, 7)).slice(0, n).map(f => f.id)
    const own = s && folkBy.has(`at-${s.place.id}`) ? [`at-${s.place.id}`] : []; if (ask.village) {
      // Whoever is at a house belongs to it.
      const list = [...own]; for (const kind of ask.village.slice(own.length)) { const all = VILLAGERS.filter(f => !list.includes(f.id)), fits = all.filter(f => f.id.split('-')[0] === kind); list.push(from(fits.length ? fits : all, 1)[0] ?? from(all, 1)[0]) } return list
    }
    return [...own, ...from(WILD, ask.people - own.length)]
  }
  const hut = (seed: number) => ['shop', 'cafe', 'home', 'workshop', 'garden', 'home'].sort((a, b) => hash2(seed, seedFrom(a) % 997, 9) - hash2(seed, seedFrom(b) % 997, 9))
  function goIn(at: At, spot: Spot | null): void {
    if (busy || visit) return; busy = true; hero.way = []; hero.to = null; flight = null; wish = null; hideTip(); $('card').hidden = true; const p = seen(at), seed = spot?.camp ?? seedFrom(spot ? spot.place.id : `${at.lat.toFixed(2)},${at.lon.toFixed(2)}`) % 1000003
    const village = spot?.place.village ? hut(seed).slice(0, 1 + Math.floor(hash2(seed, 2, 5) * 4)) : null, ask = terrain(at, seed, village, village ? village.length : spot && spot.camp === null ? 2 : 3)
    const wild = !spot, target = spot ?? world.plant({ lat: +at.lat.toFixed(3), lon: +at.lon.toFixed(3) }, seed), cast = castFor(target, ask, seed), tongues = heardAt(at.lat, at.lon), codes = tongues.map(t => t.code), inRing = world.inside(target.place).much > .4 && (target.camp !== null || target.free), free = target.free || inRing
    target.cast = cast; let ready: Made | null = null
    const open = () => {
      if (!ready) return; const people = cast.map((id, i) => { const folk = folkBy.get(id)!, own = (seed * 7 + i * 131 + seedFrom(id) % 9973) % 100003; return { folk, name: nameFor(codes, own), look: lookOf(own), seed: own, answer: target.answers[id] ?? null } }), ground = new Ground(ready, people, free, spot?.place.icon ?? null)
      const back = { eye: { ...eye }, hero: { lat: hero.lat, lon: hero.lon } }, k = clamp(Math.max(kNear(), Math.ceil(Math.max(SW / ground.scene.pw, SH / ground.scene.ph)), Math.round(eye.s / T)), 1, kmax), title = label(target) || `Out in the wild${nearest(at) ? `, ${nearest(at)}` : ''}`
      visit = { spot: target, at, ground, k, cam: { x: ground.hero.x, y: ground.hero.y }, look: null, back, talk: null, marks: 0, grew: false, free, title, inner: false }; document.body.classList.add('is-in'); busy = false; for (const [, el] of tags) el.hidden = true; inHead(); iris = { t: 0, shut: false, x: SW / 2, y: SH / 2, then: null, hold: false }
    }
    iris = { t: 0, shut: true, x: p.x, y: p.y, then: open, hold: true }; void wild
    void askZone({ zone: ask }).then(done => { if ('zone' in done) { ready = done.zone; if (iris) iris.hold = false } else { console.error('failed' in done ? done.failed : done); world.forget(target); busy = false; iris = null; news('Nobody can get in there.') } })
  }
  const small = (t: string) => t[0].toLowerCase() + t.slice(1)
  const nearest = (at: At): string => { const s = world.near(at, 400).find(o => o.place.name && (world.known(o) || o.told)); return s ? `${wayTo(s.place, at)} of ${s.place.name}` : '' }
  function goOut(): void {
    if (!visit || (iris && iris.shut)) return; const v = visit, before = new Set(visible.filter(o => o.as === 'caught').map(o => o.s)); hush()
    const h = v.ground.hero, k = v.k; iris = { t: 0, shut: true, x: SW / 2 + (h.x - v.cam.x) * k, y: SH / 2 + (h.y - 12 - v.cam.y) * k, hold: false, then: () => {
      visit = null; document.body.classList.remove('is-in'); for (const [, el] of bubbles) el.remove(); bubbles.clear(); const s = v.spot!, kept = s.done > 0 || s.camp === null; if (!kept) world.forget(s)
      const stay = world.inside(v.at).much > -.1; Object.assign(eye, v.back.eye); if (eye.s < base()) eye.s = T * clamp(Math.max(kmin + 1, Math.round(ratio * 2)), kmin, kmax)
      if (stay) { const p = pageNear(v.at.lat, v.at.lon), spot = onPage(p, v.at.lat, v.at.lon), out = offPage(p, spot.x + (s.camp === null ? 2 : 1), spot.y + .5); Object.assign(hero, world.inside(out).much > .2 && landAt(out) ? out : v.at) } else Object.assign(hero, v.back.hero)
      eye.lat = hero.lat; eye.lon = hero.lon; follow = true; hero.way = []; changed(); iris = { t: 0, shut: false, x: SW / 2, y: SH / 2, then: null, hold: false }
      const fresh = visible.filter(o => o.as === 'caught' && !before.has(o.s) && o.s !== s).map(o => o.s.place.name || small(nameless(o.s))); const report = [...v.grew ? [s.camp !== null ? `Your flag holds the land for ${Math.round(s.goal * KM)} km around it.` : `${label(s)} is free.`] : [], ...v.marks ? [v.marks === 1 ? 'One new question mark.' : `${v.marks} new question marks.`] : []]; if (report.length || fresh.length) news([...report, ...fresh.length ? [`In sight now: ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}.`] : []].join(' ')); if (s.camp !== null && s.done > 0) show(s)
    } }
  }

  // --- Talking --------------------------------------------------------------------------------------------------
  const quote = (text: string) => `“${text}”`, by = (p: Someone) => p.name ? `${p.name}, ${p.folk.who}` : `Somebody ${p.folk.who}`
  let mouth = 0, faceOf: Someone | null = null
  function lines(p: Someone, said: string[], answers: [string, () => void][]): void {
    faceOf = p; mouth = .5 + said.join('').length / 55; $('talk').hidden = false; $('talk-name').textContent = p.name || 'Somebody'; $('talk-who').textContent = p.folk.who; $('talk-said').replaceChildren(...said.map(t => { const e = document.createElement('p'); e.textContent = t; return e }))
    $('talk-answers').replaceChildren(...answers.map(([text, act]) => { const b = document.createElement('button'); b.textContent = text; b.onclick = act; return b })); ($('talk-answers').firstElementChild as HTMLElement | null)?.focus({ preventScroll: true })
  }
  const hush = () => { $('talk').hidden = true; faceOf = null; if (visit) visit.talk = null }
  function talkTo(p: Someone): void {
    const v = visit!, s = v.spot!; v.talk = p; const { folk } = p, tongues = heardAt(v.at.lat, v.at.lon).map(t => t.own)
    const tell = (): string[] => { const told = world.tell(v.at, by(p), label(s) || v.title, (o, way) => taleOf(o, way, heardAt(o.place.lat, o.place.lon).map(t => t.own))); if (told) { v.marks++; return [told.told!.said] } return [] }
    if (p.answer !== null) { const later = folk.turns[p.answer].later; world.talked(v.at); lines(p, [later], [['What is around here?', () => { const more = tell(); lines(p, more.length ? more : ['You know more about that than I do by now.'], [['Goodbye.', hush]]); save() }], ['Goodbye.', hush]]); return }
    lines(p, [folk.ask], folk.turns.map((turn, i) => [turn.say, () => {
      p.answer = i; const first = s.done === 0, goal = s.goal; v.ground.understand(p, i); world.understood(s, v.ground.people.length, folk.id, i)
      if (s.camp !== null && first) { s.place.name = folk.spot; s.place.known = by(p) } const more = tell(); if (s.goal > goal) v.grew = true
      v.title = label(s) || v.title; inHead(); lines(p, [turn.back, ...more], [['Goodbye.', () => { hush(); if (v.ground.people.every(o => o.understood)) inHead() }]]); save()
    }]))
    void tongues
  }
  function inHead(): void { const v = visit!; $('in-title').textContent = v.title; const all = v.ground.people.length, done = v.ground.people.filter(p => p.answer !== null).length; $('in-note').textContent = done === all ? 'Everybody here has been understood.' : v.free ? `Free land. ${done} of ${all} people talked with.` : `${done} of ${all} people understood.${v.spot!.camp !== null ? ' Each one pushes the light farther.' : ' The brambles let go once all of them are.'}`; $('in-langs').replaceChildren(...chips(v.at)) }

  // --- What is drawn --------------------------------------------------------------------------------------------
  const grid = () => Math.max(Math.ceil(ratio * 1.5), Math.ceil(Math.sqrt(SW * SH / 130000))), order = new Map<Spot, number>(), number = (s: Spot) => { const n = order.get(s) ?? order.size; order.set(s, n); return n }
  let hovered: Spot | null = null, shown: Spot | null = null
  function actorsOn(at: PageAt, cx: number, cy: number, vw: number, vh: number): Actor[] {
    const list: Actor[] = []
    for (const { s, as } of visible) {
      const p = place(at, s), x = p.x * T, y = p.y * T; if (x < cx - 90 || x > cx + vw + 90 || y < cy - 60 || y > cy + vh + 90) continue; const looks = looksOf(s, number(s))
      if (as === 'told') { list.push({ y: 1e6, draw: (paper, ox, oy) => paper.drawImage(ASKING, Math.round(x - ox) - 8, Math.round(y - oy) - 30 + Math.round(Math.sin(clock * 3 + p.x) * 2)) }); continue }
      const knot = knots.get(s) ?? 0
      list.push({ y, draw: (paper, ox, oy) => {
        const X = Math.round(x - ox), Y = Math.round(y - oy), sh = shadeOf(Math.min(52, looks.w - 4)); paper.drawImage(sh, X - (sh.width >> 1) + 2, Y - (sh.height >> 1)); const left = X - (looks.w >> 1), top = Y + 6 - looks.h + 2
        if (s === hovered || s === shown) { paper.fillStyle = 'rgba(255,240,170,.28)'; paper.beginPath(); paper.ellipse(X, Y + 1, looks.w * .72, looks.w * .34, 0, 0, 7); paper.fill() }
        if (as !== 'free') paper.drawImage(looks.snared, left - looks.dx, top - looks.dy); else { const frames = looks.free; paper.drawImage(frames[Math.floor(clock * 5) % frames.length], left, top); if (knot > 0 && s.camp === null) { const g = looks.going(); paper.drawImage(g[clamp(Math.floor((1 - knot) * g.length), 0, g.length - 1)], left - looks.dx, top - looks.dy) } }
      } })
    }
    if (!flight || !flight.carry) { const h = onPage(at, hero.lat, hero.lon), x = h.x * T, y = h.y * T; list.push({ y, draw: (paper, ox, oy) => { const X = Math.round(x - ox), Y = Math.round(y - oy), tile = Math.floor((y - 1) / T) * PW + Math.floor(x / T), afloat = sheet!.page.ground[tile] === GROUND.sea && x > 0 && y > 0 && x < PW * T && y < PH * T; if (!afloat) paper.drawImage(shadeOf(12), X - 5, Y - 3); drawBody(paper, BONES[hero.face][hero.step ? Math.floor(hero.step) % 4 : 0], X, Y + (afloat ? 4 : 0), hero.left && hero.face === 'side'); if (afloat) paper.drawImage(BOAT, X - (BOAT.width >> 1), Y + 8 - BOAT.height) } }) }
    return list
  }
  function drawSheet(on: NonNullable<typeof sheet>, alpha: number): void {
    const q = eye.s / T, whole = Math.abs(q - Math.round(q)) < .001, p = onPage(on.at, eye.lat, eye.lon), left = p.x * T - SW / 2 / q, top = p.y * T - SH / 2 / q, cx = Math.floor(left), cy = Math.floor(top), vw = Math.ceil(SW / q) + 2, vh = Math.ceil(SH / q) + 2
    stage.fit(vw, vh); on.scene.paint(stage, cx, cy, vw, vh, clock, actorsOn(on.at, cx, cy, vw, vh)); const ox = (cx - left) * q, oy = (cy - top) * q
    front.globalAlpha = alpha; front.imageSmoothingEnabled = false; front.drawImage(stage.canvas, 0, 0, vw, vh, whole ? Math.round(ox) : ox, whole ? Math.round(oy) : oy, vw * q, vh * q); front.globalAlpha = 1
  }
  const covers = (on: NonNullable<typeof sheet>) => { const p = onPage(on.at, eye.lat, eye.lon), w = SW / 2 / eye.s, h = SH / 2 / eye.s; return p.x - w > 0 && p.y - h > 0 && p.x + w < PW && p.y + h < PH }
  let globeStale = true
  function drawWorld(): void {
    const closeness = clamp((eye.s / base() - .64) / .3, 0, 1), alpha = sheet ? soft(closeness) : 0
    if (alpha < 1 || !sheet || !covers(sheet) || fade < 1) {
      const P = grid(); if (globeStale) { layGlobe(); globeStale = false } globeView.paint(eye, ROUND * eye.s / P, Math.ceil(SW / P), Math.ceil(SH / P), SW / 2 / P, SH / 2 / P, clock, clamp(1.7 - eye.s / fit / 1.6, 0, 1))
      front.imageSmoothingEnabled = false; front.drawImage(globeView.stage.canvas, 0, 0, Math.ceil(SW / P), Math.ceil(SH / P), 0, 0, Math.ceil(SW / P) * P, Math.ceil(SH / P) * P)
      if (alpha < 1) { front.globalAlpha = 1 - alpha; drawHalos(); drawMarks(); front.globalAlpha = 1 }
    }
    if (sheet && alpha > 0) { if (older && fade < 1) drawSheet(older, alpha); drawSheet(sheet, older ? alpha * soft(fade) : alpha) }
    thread()
  }
  /** From far off a ring is a light, and one sees at once which of them is weak. */
  function drawHalos(): void {
    const far = clamp(1.4 - eye.s / (base() * .3), 0, 1); if (!far) return; front.globalCompositeOperation = 'lighter'
    for (const ring of world.rings) { let lat = 0, lon = 0, wide = 0; const h = ring.heart.place; for (const m of ring.members) { lat += m.place.lat; lon += turned(m.place.lon - h.lon) } const at = { lat: lat / ring.members.length, lon: h.lon + lon / ring.members.length }; for (const m of ring.members) wide = Math.max(wide, kmTo(at, m.place) / KM + m.r); const p = seen(at); if (p.front < .1) continue
      const power = .15 + .85 * world.fresh(ring), r = Math.max(wide * eye.s * 1.5, 26 * ratio) * (1 + .05 * Math.sin(clock * 2)), g = front.createRadialGradient(p.x, p.y, r * .2, p.x, p.y, r); g.addColorStop(0, `rgba(255,214,120,${.5 * power * far})`); g.addColorStop(.45, `rgba(255,190,80,${.26 * power * far})`); g.addColorStop(1, 'rgba(255,170,60,0)'); front.fillStyle = g; front.fillRect(p.x - r, p.y - r, r * 2, r * 2) }
    front.globalCompositeOperation = 'source-over'
  }
  /** Places as they look from far off. */
  function drawMarks(): void {
    const big = eye.s > base() * .3, q = Math.max(1, Math.round(ratio * (big ? 1 : 1.6))), rank = { landing: 0, told: 1, caught: 2, free: 3 }
    for (const { s, as } of [...visible].sort((a, b) => rank[a.as] - rank[b.as])) {
      const p = seen(s.place); if (p.front < .1 || p.x < -40 || p.y < -40 || p.x > SW + 40 || p.y > SH + 40) continue; const looks = looksOf(s, number(s)), art = as === 'told' ? big ? ASKING : MARKS.told : big ? as === 'free' ? looks.small : looks.smallSnared : as === 'free' ? s.camp !== null ? MARKS.flag : s.place.village ? MARKS.free : MARKS.sight : MARKS.caught
      const k = (s === hovered || s === shown ? 1.5 : 1) * q * (big ? Math.max(1, Math.round(eye.s / 9 / ratio)) : eye.s < fit * 1.6 && as !== 'free' && as !== 'told' ? .75 : 1); front.drawImage(art, Math.round(p.x - art.width * k / 2), Math.round(p.y - art.height * k * .8), art.width * k, art.height * k)
    }
    const h = flight?.carry ? { x: SW / 2, y: SH / 2, front: 1 } : seen(hero); if (h.front > .05) { const k = eye.s < fit * 1.7 ? ratio : Math.max(kmin * .9, ratio * 1.15), art = BONES[hero.face][flight?.carry ? Math.floor(clock * 8) % 4 : 0], up = flight?.carry ? 6 * ratio + Math.sin(clock * 9) * 2 * ratio : 0; front.drawImage(art, Math.round(h.x - 10 * k), Math.round(h.y - 28 * k - up), art.width * k, art.height * k) }
  }
  /** From the one who told about a place to the place itself. */
  function thread(): void {
    const s = shown?.told && !world.seen(shown) ? shown : hovered?.told && !world.seen(hovered) ? hovered : null; if (!s?.told) return; const a = seen(s.told), b = stood(s); if (a.front < .05 || b.front < .05) return
    const long = Math.hypot(b.x - a.x, b.y - a.y), gap = 13 * ratio, size = Math.max(3, Math.round(3.4 * ratio)); for (let d = (clock * 26 * ratio) % gap; d < long; d += gap) { const x = a.x + (b.x - a.x) * d / long, y = a.y + (b.y - a.y) * d / long - Math.sin(d / long * Math.PI) * Math.min(60 * ratio, long * .14); if (x < 0 || y < 0 || x > SW || y > SH) continue; front.fillStyle = '#3a2410'; front.fillRect(Math.round(x) - 1, Math.round(y) - 1, size + 2, size + 2); front.fillStyle = '#ffe38a'; front.fillRect(Math.round(x), Math.round(y), size, size) }
  }

  // --- Names on the map, each only where there is room for it ---------------------------------------------------
  const tags = new Map<Spot, HTMLElement>(), bubbles = new Map<Someone, HTMLElement>(), ruler = document.createElement('canvas').getContext('2d')!, widths = new Map<string, number>()
  const wide = (text: string) => { const w = widths.get(text) ?? (ruler.font = '600 13px "Segoe UI", system-ui, sans-serif', ruler.measureText(text).width + 18); widths.set(text, w); return w }
  const label = (s: Spot) => s.place.name || (s.camp !== null ? '' : nameless(s))
  function drawTags(): void {
    const closeness = eye.s / base(), taken: { x: number; y: number; w: number }[] = [], boxes = covered(), list: { s: Spot; x: number; y: number; cls: string; rank: number }[] = []
    for (const { s, as } of visible) {
      const first = s === hovered || s === shown; if (as === 'told') continue; const heart = s.ring?.heart === s; if (!first && closeness < .62 && !(closeness > .25 && as !== 'landing') && !heart && !(as === 'landing' && closeness > .12)) continue
      const p = stood(s); if (p.front < .12 || p.x < -60 || p.y < -30 || p.x > SW + 60 || p.y > SH + 30) continue; const drop = closeness > .84 ? 9 * eye.s / T : 7 * ratio; list.push({ s, x: p.x / ratio, y: (p.y + drop) / ratio, cls: as === 'free' ? s.camp !== null ? 'is-flag' : 'is-free' : as === 'told' ? 'is-told' : 'is-tangled', rank: first ? 0 : heart ? 1 : as === 'caught' ? 2 : as === 'free' ? 3 : 4 })
    }
    const now = new Set<Spot>(); for (const t of list.sort((a, b) => a.rank - b.rank || a.y - b.y)) {
      const text = as(t.s), w = wide(text); if (!text || (t.rank && (taken.some(o => Math.abs(o.x - t.x) < (o.w + w) / 2 && Math.abs(o.y - t.y) < 21) || boxes.some(b => t.x + w / 2 > b.left && t.x - w / 2 < b.right && t.y + 20 > b.top && t.y < b.bottom)))) continue
      taken.push({ x: t.x, y: t.y, w }); now.add(t.s); let el = tags.get(t.s); if (!el) { el = document.createElement('b'); $('tags').append(el); tags.set(t.s, el) } if (el.textContent !== text) el.textContent = text; el.className = t.cls; el.hidden = false; el.style.transform = `translate(${Math.round(t.x)}px,${Math.round(t.y)}px) translateX(-50%)`
    }
    for (const [s, el] of tags) if (!now.has(s)) { if (tags.size > 260) { el.remove(); tags.delete(s) } else el.hidden = true }
    function as(s: Spot): string { return visible.find(v => v.s === s)?.as === 'told' ? '?' : label(s) }
  }
  const covered = () => [...document.querySelectorAll<HTMLElement>('.panel')].filter(e => !e.hidden && e.offsetParent !== null || e.id === 'bar').map(e => e.getBoundingClientRect())

  function drawVisit(dt: number): void {
    const v = visit!, { ground, k } = v, { scene } = ground, vw = Math.ceil(SW / k) + 1, vh = Math.ceil(SH / k) + 1, aim = v.talk ? { x: (ground.hero.x + v.talk.x) / 2, y: (ground.hero.y + v.talk.y) / 2 - 12 } : v.look ?? { x: ground.hero.x, y: ground.hero.y - 10 }, ease = 1 - Math.exp(-dt * 6), hx = SW / 2 / k, hy = SH / 2 / k
    v.cam.x += (clamp(aim.x, Math.min(hx, scene.pw / 2), Math.max(scene.pw - hx, scene.pw / 2)) - v.cam.x) * ease; // Whoever talks is not to stand behind what they say.
    let to = clamp(aim.y, Math.min(hy, scene.ph / 2), Math.max(scene.ph - hy, scene.ph / 2)); if (v.talk) to = Math.max(to, Math.max(ground.hero.y, v.talk.y) - (SH / 2 - ($('talk').offsetHeight + 40) * ratio) / k); v.cam.y += (to - v.cam.y) * ease
    const left = v.cam.x - hx, top = v.cam.y - hy, cx = Math.floor(left), cy = Math.floor(top); near.fit(vw, vh); front.fillStyle = '#1a0f2e'; front.fillRect(0, 0, SW, SH); scene.paint(near, cx, cy, vw, vh, clock, ground.actors(clock)); front.imageSmoothingEnabled = false; front.drawImage(near.canvas, 0, 0, vw, vh, Math.round((cx - left) * k), Math.round((cy - top) * k), vw * k, vh * k)
    // What they call out, over their heads.
    for (const p of ground.people) {
      let el = bubbles.get(p); const x = (p.x - left) * k / ratio, y = (p.y - 33 - top) * k / ratio, on = p.answer === null && v.talk !== p && x > 10 && x < innerWidth - 10 && y > 40 && y < innerHeight + 10 && !iris; if (!on) { if (el) el.hidden = true; continue }
      if (!el) { el = document.createElement('button'); el.className = 'bubble'; el.textContent = p.folk.call; el.onclick = () => approach(p); $('tags').append(el); bubbles.set(p, el) } el.hidden = false; const half = Math.min(120, wide(p.folk.call) / 2), box = $('in').getBoundingClientRect(), under = y - 34 < box.bottom && x - half < box.right + 6, talk = $('talk').hidden ? innerHeight : $('talk').getBoundingClientRect().top; if (y > talk + 8) { el.hidden = true; continue } el.style.transform = `translate(${Math.round(under ? box.right + half + 10 : clamp(x, half + 8, innerWidth - half - 8))}px,${Math.round(under ? Math.max(y, 48) : y)}px) translate(-50%,-100%)`
    }
  }
  function drawIris(): void { document.body.classList.toggle('is-turning', iris !== null); if (!iris) return; const far = Math.hypot(Math.max(iris.x, SW - iris.x), Math.max(iris.y, SH - iris.y)), r = far * soft(clamp(iris.shut ? 1 - iris.t : iris.t, 0, 1)); front.fillStyle = '#1a0f2e'; front.beginPath(); front.rect(0, 0, SW, SH); if (r > .5) front.arc(iris.x, iris.y, r, 0, Math.PI * 2, true); front.fill(); if (r > .5) { front.strokeStyle = '#f2c244'; front.lineWidth = 3 * ratio; front.beginPath(); front.arc(iris.x, iris.y, r, 0, 7); front.stroke() } }

  // --- Time goes by ---------------------------------------------------------------------------------------------
  let before = 0, skip = 0
  function frame(now: number): void { const dt = Math.min(.05, (now - before) / 1000 || .016); before = now; tick(dt); requestAnimationFrame(frame) }
  function tick(dt: number): void {
    clock += dt
    if (iris) { if (iris.shut && iris.t >= 1) { if (!iris.hold) { const { then } = iris; iris = null; then?.() } } else { iris.t += dt / (iris.shut ? .34 : .5); if (!iris.shut && iris.t >= 1) iris = null } }
    if (visit) { if (visit.ground.tick(dt, clock, $('talk').hidden ? keys() : { x: 0, y: 0 })) { const { to } = visit.ground.hero; visit.ground.hero.to = null; if (to) talkTo(to) } if (keys().x || keys().y) visit.look = null; const { hero: h, scene: g } = visit.ground, tx = Math.floor(h.x / T), ty = Math.floor((h.y - 1) / T), rim = tx < 1 || ty < 1 || tx > g.w - 2 || ty > g.h - 2; if (!rim) visit.inner = true; else if (visit.inner && !visit.talk && !iris) goOut(); drawVisit(dt); drawIris(); if (faceOf) drawFace(dt); return }
    // The land follows what has been said.
    let moving = false; for (const s of world.spots) if (s.r !== s.goal && !(iris && iris.shut)) { moving = true; s.r = s.goal > s.r ? Math.min(s.goal, s.r + dt * 6.5) : Math.max(s.goal, s.r - dt * 3.4) }
    for (const { s, as } of visible) { const k = knots.get(s), to = as === 'free' ? 0 : 1; if (k === undefined) knots.set(s, to); else if (k !== to) knots.set(s, to ? 1 : Math.max(0, k - dt * .8)) }
    let bright = false; for (const r of world.rings) if (r.flare > 0) { r.flare = Math.max(0, r.flare - dt * .6); bright = true }
    if (moving || bright) { skip++; if (sheet && eye.s > base() * .6) { if (moving) layOn(sheet); else sheet.scene.lights = lights() } if (skip % 3 === 0 || !moving) globeStale = true }
    if (sheet) sheet.scene.tick(dt); fade = Math.min(1, fade + dt * 3); if (fade === 1) older = null
    if (flight) {
      const f = flight; if (f.t > .3 * f.long || !f.dip || eye.s < base() * .7 || sheets.has(pageNear(f.b.lat, f.b.lon).key)) f.t += dt; else f.t += dt * .6
      // Nobody comes down on a page that is not painted yet.
      if (f.s1 > base() * .9 && f.t / f.long > .72 && !sheets.has(pageNear(f.b.lat, f.b.lon).key)) f.t = .72 * f.long
      const u = soft(clamp(f.t / f.long, 0, 1)), i = Math.min(79, Math.floor(u * 80)), p = f.sums[i] + (f.sums[i + 1] - f.sums[i]) * (u * 80 - i), at = slerp(f.a, f.b, p); eye.lat = clamp(at.lat, -84, 84); eye.lon = turned(at.lon); eye.s = Math.max(fit * .9, Math.exp(Math.log(f.s0) + (Math.log(f.s1) - Math.log(f.s0)) * u - f.dip * 4 * u * (1 - u))); if (f.carry) { hero.lat = at.lat; hero.lon = at.lon } if (f.t >= f.long) { eye.s = f.s1; flight = null; f.then?.() }
    } else if (wish) { const w = wish, k = 1 - Math.exp(-dt * 11); eye.s = Math.exp(Math.log(eye.s) + (Math.log(w.s) - Math.log(eye.s)) * k); if (Math.abs(eye.s / w.s - 1) < .004) { eye.s = w.s; wish = null } if (w.at && !follow) pin(w.at, w.px, w.py) }
    stepOnMap(dt); if (follow && !flight) { const k = 1 - Math.exp(-dt * 5); eye.lat += (hero.lat - eye.lat) * k; eye.lon = turned(eye.lon + turned(hero.lon - eye.lon) * k) }
    turnPages(); drawWorld(); drawTags(); drawIris(); const meter = Math.log(eye.s / fit) / Math.log(T * kmax / fit); $('where').style.setProperty('--at', String(clamp(meter, 0, 1))); $('me').hidden = follow
  }
  const face = $<HTMLCanvasElement>('face').getContext('2d')!, faces = new Map<string, HTMLCanvasElement>()
  function drawFace(dt: number): void { mouth = Math.max(0, mouth - dt); const p = faceOf!, open = mouth > 0 && Math.floor(clock * 9) % 2 === 0, blink = Math.floor(clock * 6) % 23 === 0, key = `${p.seed}:${p.folk.id}:${open}:${blink}`; let art = faces.get(key); if (!art) { art = toCanvas(portrait(p.look, { mouth: open ? 'open' : 'closed', blink }, p.seed % 97)); faces.set(key, art) } face.drawImage(art, 0, 0) }

  // --- What the cards say ---------------------------------------------------------------------------------------
  const chips = (at: At) => heardAt(at.lat, at.lon).map(t => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = t.own; b.title = `Light up everywhere people speak ${t.name}`; b.onclick = () => light(t.code, t.own); return b })
  let lit = ''
  /** Pressed once it lights up, pressed again it goes out. */
  function light(code: string, own: string): void { lit = lit === code ? '' : code; globeView.tongue = lit ? reachOf(code, globe.ground) : null; if (visit) { news(lit ? `On the globe, everywhere people speak ${own} is lit up now.` : 'The light on the globe is out.'); return } news(lit ? `Lit up: everywhere people speak ${own}.` : ''); if (lit) fly({ lat: eye.lat, lon: eye.lon }, fit, false) }
  const heard = (s: Spot) => `${s.told!.by}${s.told!.by.includes(',') ? ',' : ''} told you about this${s.told!.where ? ` at ${s.told!.where}` : ''}`
  const cap = (t: string) => t ? t[0].toUpperCase() + t.slice(1) : t, reachable = (s: Spot) => sheet !== null && flat() && walkable(s)
  const walkable = (s: Spot) => { const p = onPage(sheet!.at, s.place.lat, s.place.lon), h = onPage(sheet!.at, hero.lat, hero.lon); return Math.hypot(p.x - h.x, p.y - h.y) < 60 && world.inside(s.place).much > .3 && world.inside(hero).by?.ring === world.inside(s.place).by?.ring }
  function show(s: Spot | null): void {
    shown = s; $('card').hidden = !s; if (!s) return; const { place: p } = s, as = visible.find(v => v.s === s)?.as ?? 'told', buttons: [string, () => void, boolean?][] = [], text: string[] = []; let title = label(s), said = ''
    const enter = () => goIn(p, s)
    if (as === 'told') {
      title = s.lost ? label(s) || 'A flag that fell' : 'Something is out there'; const short = world.short(p)
      if (s.lost) text.push(`You were here. The brambles took it back on day ${s.lost}.`); if (s.told) { said = s.told.said; text.push(`${heard(s)}, on day ${s.told.day}. That is ${Math.round(kmTo(s.told, p) / 10) * 10} km ${wayTo(p, s.told)} of it.`) }
      if (short && short.km > 0) { text.push(short.km < 2500 ? `The light is ${Math.max(10, Math.round(short.km / 10) * 10)} km short of it.` : 'It is on another side of the world.'); if (short.km < 2500) buttons.push(['Push toward it', () => push(s)]) } if (s.told) buttons.push(['Who told me?', () => { fly(s.told!, Math.max(eye.s, base()), false) }, true]); buttons.push(['Come down there', enter, true])
    } else if (s.camp !== null) { text.push(`You planted this flag. ${s.done === 1 ? 'One person' : `${s.done} people`} out here can be understood${s.done < s.cast.length ? `, ${s.cast.length - s.done} not yet` : ''}.`, `Met here first: ${p.known}.`, `It holds the land for ${Math.round(s.goal * KM)} km around it.`); buttons.push([s.done < s.cast.length ? 'Go in and push farther' : 'Go in', enter]) }
    else if (as === 'free') { if (p.known) text.push(p.village ? `Known for ${p.known}.` : `${cap(p.known)}.`); if (p.who) text.push(`Here: ${p.who}.`); if (p.gives) text.push(`Yours now: ${p.gives}.`); buttons.push(['Go in', enter], ['Ask what is around here', () => { world.talked(p); const told = world.tell(p, p.who ? cap(p.who) : 'Somebody', label(s), (o, way) => taleOf(o, way, heardAt(o.place.lat, o.place.lon).map(t => t.own))); changed(); show(s); $('said').textContent = quote(told ? told.told!.said : 'You know more about that than I do by now.') }, true]) }
    else { if (p.known) text.push(p.village ? `Known for ${p.known}.` : `${cap(p.known)}.`); text.push(p.who ? `Caught in the brambles: ${p.who}.` : 'The brambles have it. Somebody in there is calling.'); buttons.push([as === 'landing' ? 'Come down here' : 'Go in', () => { if (as === 'landing') { fly({ lat: p.lat, lon: p.lon }, Math.max(base() * 2, T * Math.round(ratio * 2)), true, () => { world.land(s); changed(); show(s) }) } else enter() }], ['Short cut: clear it', () => { clear(s) }, true]) }
    $('name').textContent = title; $('about').replaceChildren(...text.map(t => { const e = document.createElement('p'); e.textContent = t; return e })); $('said').textContent = said ? quote(said) : ''; $('langs').replaceChildren(...as === 'told' && !s.lost ? [] : chips(p))
    if (as !== 'told' && as !== 'landing') { const h = kmTo(hero, p) / KM; if (h > 3.2) buttons.push([reachable(s) ? 'Walk there' : 'Fly there', () => { if (!reachable(s) || !beside(s)) hop(s) }, true]) }
    $('do').replaceChildren(...buttons.map(([t, act, quiet]) => { const b = document.createElement('button'); b.textContent = t; if (quiet) b.className = 'quiet'; b.onclick = act; return b }))
    requestAnimationFrame(() => makeRoom(s))
  }
  /** What a card is about is not to lie under the card. */
  function makeRoom(s: Spot): void {
    if (shown !== s || visit || flight || iris || hero.way.length) return; const r = $('card').getBoundingClientRect(), p = stood(s), x = p.x / ratio, y = p.y / ratio; if (p.front < .1 || !r.width) return
    const under = x > r.left - 44 && y > r.top - 20 && y < r.bottom + 60, off = x < 24 || y < 70 || x > innerWidth - 24 || y > innerHeight - 24; if (!under && !off) return
    const broad = r.width > innerWidth * .7, to = geoAt(SW / 2 + p.x - (broad ? innerWidth / 2 : r.left / 2) * ratio, SH / 2 + p.y - (broad ? r.top / 2 + 30 : innerHeight / 2) * ratio); if (to) fly(to, eye.s, false)
  }
  const beside = (s: Spot) => { const p = onPage(sheet!.at, s.place.lat, s.place.lon); return [1.8, -1.8, 0].some(dx => walkTo(offPage(sheet!.at, p.x + dx, p.y + .6), s)) }
  const hop = (s: Spot) => fly({ lat: s.place.lat - .06, lon: s.place.lon + .26 / Math.cos(s.place.lat * RAD) }, Math.max(base() * 1, eye.s), true, () => { follow = true; show(s); save() })
  function clear(s: Spot): void { const was = new Set(visible.filter(o => o.as === 'caught').map(o => o.s)); if (s.goal === 0 && world.inside(s.place).much < 0) world.land(s); world.understood(s, 1); changed(); const fresh = visible.filter(o => o.as === 'caught' && !was.has(o.s)).map(o => o.s.place.name || small(nameless(o.s))); news(fresh.length ? `In sight now: ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}.` : 'Nothing new in sight. Ask around, or plant a flag at the edge.'); show(s) }
  /** Goes in at the edge of the light, where it is nearest to a question mark. */
  function push(s: Spot): void {
    const short = world.short(s.place); if (!short) return goIn(s.place, s); const { from } = short, all = kmTo(from.place, s.place), out = Math.min((from.goal + 3) * KM, Math.max(all - 4.2 * KM, (from.goal - 1) * KM)), aim = toward(from.place, s.place, out); let best: At | null = null, least = Infinity
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) { const at = { lat: aim.lat + dy * KM * .9 / DEG, lon: turned(aim.lon + dx * KM * .9 / DEG / Math.cos(aim.lat * RAD)) }; if (!landAt(at)) continue; const d = kmTo(at, aim) + kmTo(at, s.place) * .5; if (d < least && world.near(at, 20).every(o => o.camp === null)) { least = d; best = at } }
    if (!best) { news('There is only water that way. Come down over there instead.'); return } const to = best; fly(to, Math.max(eye.s, base()), false, () => goIn(to, null))
  }
  function status(): void {
    $('rings').replaceChildren(...world.rings.map(ring => { const row = document.createElement('button'), bar = document.createElement('span'), since = world.day - ring.talked, more = ring.members.length - 1, left = world.pace + 1 - since; bar.style.setProperty('--full', String(world.fresh(ring))); row.append(bar, `${label(ring.heart) || 'A flag'}${more ? ` and ${more} more` : ''}: ${world.pace === 0 ? 'never grows back' : since === 0 ? 'talked today' : left > 0 ? `${since} ${since === 1 ? 'day' : 'days'} quiet, brambles in ${left}` : 'brambles are taking it back'}`); row.onclick = () => { hop(ring.heart) }; return row }))
    const free = visible.filter(v => v.as === 'free' && v.s.camp === null).length, flags = visible.filter(v => v.as === 'free' && v.s.camp !== null).length, caught = visible.filter(v => v.as === 'caught').length, told = visible.filter(v => v.as === 'told').length; $('count').textContent = `Day ${world.day}. ${free} free, ${flags} ${flags === 1 ? 'flag' : 'flags'}, ${caught} tangled in sight, ${told} question ${told === 1 ? 'mark' : 'marks'}`
  }
  let newsTimer = 0; function news(text: string): void { $('news').textContent = text; $('news').hidden = !text; clearTimeout(newsTimer); newsTimer = window.setTimeout(() => { $('news').hidden = true }, 6500) }

  // --- What is under the pointer --------------------------------------------------------------------------------
  function hit(px: number, py: number): Spot | null {
    let best: Spot | null = null, least = Infinity; const map = eye.s > base() * .8, big = eye.s > base() * .3
    for (const { s, as } of visible) { const p = stood(s); if (p.front < .1) continue; const looks = looksOf(s, number(s)), tall = map ? as === 'told' ? 20 * eye.s / T : looks.h * .5 * eye.s / T : 4 * ratio, r = map ? Math.max(18 * ratio, looks.w * .6 * eye.s / T) : big ? 18 * ratio : 11 * ratio, d = Math.hypot(p.x - px, p.y - tall - py); if (d < r && d < least) { least = d; best = s } } return best
  }
  function hideTip(): void { $('tip').hidden = true } let restTimer = 0
  function tip(text: string, x: number, y: number): void { const el = $('tip'); el.textContent = text; el.hidden = false; const w = el.offsetWidth, h = el.offsetHeight; el.style.transform = `translate(${clamp(x + 14, 6, innerWidth - w - 6)}px,${clamp(y + 18, 6, innerHeight - h - 6)}px)` }
  function hoverAt(x: number, y: number): void {
    const px = x * ratio, py = y * ratio; clearTimeout(restTimer); if (visit) { hideTip(); const p = under(px, py); screen.style.cursor = p ? 'pointer' : 'default'; if (p) tip(p.name ? `${p.name}, ${p.folk.who}` : `Somebody ${p.folk.who}`, x, y); return }
    hovered = hit(px, py); screen.style.cursor = hovered ? 'pointer' : 'grab'; const as = hovered && visible.find(v => v.s === hovered)?.as
    if (hovered && as === 'told') tip(hovered.told ? `${heard(hovered)}.` : 'You were here before the brambles took it back.', x, y)
    else if (hovered) tip(as === 'free' ? hovered.camp !== null ? `Your flag. ${hovered.place.known}` : `${label(hovered)}${hovered.place.known ? `: ${hovered.place.known}` : ''}` : `${label(hovered)}, caught in the brambles`, x, y)
    else { hideTip(); if (!flat()) restTimer = window.setTimeout(() => { const at = geoAt(px, py); if (at && landAt(at) && !visit && !flight) tip(`Spoken here: ${heardAt(at.lat, at.lon).map(t => t.own).join(', ')}`, x, y) }, 260) }
  }
  const spotIn = (px: number, py: number) => { const v = visit!; return { x: v.cam.x + (px - SW / 2) / v.k, y: v.cam.y + (py - SH / 2) / v.k } }, under = (px: number, py: number): Someone | null => { const q = spotIn(px, py); return visit!.ground.people.map(p => ({ p, d: Math.min(Math.hypot(p.x - q.x, p.y - 13 - q.y), p.has ? Math.hypot(p.has.x - q.x, p.has.y - 12 - q.y) + 4 : 99) })).sort((a, b) => a.d - b.d).find(o => o.d < 20)?.p ?? null }
  function approach(p: Someone): void { const v = visit!; v.look = null; if (Math.hypot(p.x - v.ground.hero.x, p.y - v.ground.hero.y) < 2.2 * T || !v.ground.goTo(p.x - 18, p.y + 4, p)) talkTo(p) }
  function tap(px: number, py: number): void {
    if (iris || busy) return; if (visit) { if (!$('talk').hidden) { hush(); return } const p = under(px, py); if (p) approach(p); else { const q = spotIn(px, py); visit.look = null; visit.ground.goTo(q.x, q.y) } return }
    const s = hit(px, py); if (s) { show(s); if (reachable(s) && s.camp === null && visible.find(v => v.s === s)?.as !== 'told') beside(s); return } show(null); const at = geoAt(px, py); if (at && flat()) walkTo(at, null)
  }
  /** Anywhere at all: a place, a flag, or land nobody has a name for. */
  function goInAt(px: number, py: number): void {
    if (visit || busy || iris) return; const s = hit(px, py); if (s && visible.find(v => v.s === s)?.as !== 'told') { goIn(s.place, s); return } const at = geoAt(px, py); if (!at) return
    const flagHere = world.near(at, 34).find(o => o.camp !== null && o.done > 0); if (flagHere) { goIn(flagHere.place, flagHere); return }
    let best: At | null = null, least = Infinity; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const q = { lat: at.lat + dy * 9 / DEG, lon: turned(at.lon + dx * 9 / DEG / Math.max(.1, Math.cos(at.lat * RAD))) }, d = Math.hypot(dx, dy); if (d < least && landAt(q)) { least = d; best = q } } if (!best) { news('That is water. Nobody to talk to but fish.'); return }
    if (eye.s < base() * .6) { const to = best; fly(to, base() * 2, true, () => goIn(to, null)) } else goIn(best, null)
  }

  const fingers = new Map<number, { x: number; y: number }>(); let grip: { x: number; y: number; at: At | null; cam: { x: number; y: number } | null; far: boolean; long: number } | null = null, pinch: { d: number; s: number; at: At | null } | null = null, last = { t: 0, x: 0, y: 0 }
  screen.onpointerdown = e => {
    screen.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); hideTip(); const px = e.offsetX * ratio, py = e.offsetY * ratio
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], mx = (a.x + b.x) / 2 * ratio, my = (a.y + b.y) / 2 * ratio; if (grip) clearTimeout(grip.long); grip = null; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: visit ? visit.k : eye.s, at: visit ? null : geoAt(mx, my) }; follow = false; flight = null; wish = null; return }
    if (e.button !== 0) return; grip = { x: px, y: py, at: visit ? null : geoAt(px, py), cam: visit ? { ...visit.cam } : null, far: false, long: e.pointerType === 'mouse' ? 0 : window.setTimeout(() => { if (grip && !grip.far) { grip = null; goInAt(px, py) } }, 520) }
  }
  screen.onpointermove = e => {
    const px = e.offsetX * ratio, py = e.offsetY * ratio; if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    if (pinch && fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d); if (visit) { if (d < .72) { pinch = null; goOut() } else setNear(Math.round(pinch.s * d)); return } eye.s = clamp(pinch.s * d, fit, T * kmax); if (pinch.at) pin(pinch.at, (a.x + b.x) / 2 * ratio, (a.y + b.y) / 2 * ratio); return }
    if (!grip) { if (e.pointerType === 'mouse') hoverAt(e.offsetX, e.offsetY); return } if (!grip.far && Math.hypot(px - grip.x, py - grip.y) > 6 * ratio) { grip.far = true; clearTimeout(grip.long); follow = false; flight = null; wish = null; screen.style.cursor = 'grabbing' } if (!grip.far) return
    if (visit) { visit.look = { x: grip.cam!.x - (px - grip.x) / visit.k, y: grip.cam!.y - (py - grip.y) / visit.k }; return } if (grip.at) pin(grip.at, px, py); else { eye.lon = turned(eye.lon - (px - grip.x) / (ROUND * eye.s) / RAD); eye.lat = clamp(eye.lat + (py - grip.y) / (ROUND * eye.s) / RAD, -84, 84); grip.x = px; grip.y = py }
  }
  const let_go = (e: PointerEvent) => {
    fingers.delete(e.pointerId); if (pinch) { if (fingers.size < 2) { pinch = null; if (!visit) snap() } return } const g = grip; grip = null; if (!g) return; clearTimeout(g.long); if (g.far) { screen.style.cursor = 'grab'; return }
    const px = e.offsetX * ratio, py = e.offsetY * ratio, again = e.timeStamp - last.t < 340 && Math.hypot(px - last.x, py - last.y) < 26 * ratio; last = again ? { t: 0, x: 0, y: 0 } : { t: e.timeStamp, x: px, y: py }; if (again && !visit) goInAt(px, py); else tap(px, py)
  }
  screen.onpointerup = let_go; screen.onpointercancel = e => { fingers.delete(e.pointerId); grip = null; pinch = null }; screen.onpointerleave = () => { hovered = null; clearTimeout(restTimer); hideTip() }
  screen.oncontextmenu = e => { e.preventDefault(); if ((e as PointerEvent).pointerType !== 'touch') { fingers.clear(); grip = null; goInAt(e.offsetX * ratio, e.offsetY * ratio) } }
  const snap = () => { const list = stops(); if (eye.s >= base() * .8) zoomTo(list.reduce((a, b) => Math.abs(Math.log(b / eye.s)) < Math.abs(Math.log(a / eye.s)) ? b : a)); else if (eye.s > base() * .6) zoomTo(base()) }
  const lowest = () => { const { scene } = visit!.ground; return Math.max(kNear() - 1, 1, Math.ceil(Math.max(SW / scene.pw, SH / scene.ph))) }, setNear = (k: number) => { if (visit) visit.k = clamp(k, lowest(), kmax) }
  let turnSum = 0, turnTimer = 0, beyond = 0, beyondTimer = 0
  function wheelStep(way: 1 | -1, px: number, py: number): void {
    if (iris || busy) return; if (visit) { if (way < 0 && visit.k <= lowest()) goOut(); else setNear(visit.k + way); return }
    // One more turn at the closest goes in, right there.
    if (way > 0 && (wish?.s ?? eye.s) >= T * kmax * .99) { beyond++; clearTimeout(beyondTimer); beyondTimer = window.setTimeout(() => { beyond = 0 }, 900); if (beyond >= 2) { beyond = 0; goInAt(px, py) } else news('Zoom in once more to go in there.'); return } beyond = 0; zoomTo(nextStop(way), px, py)
  }
  screen.addEventListener('wheel', e => {
    e.preventDefault(); const px = e.offsetX * ratio, py = e.offsetY * ratio, d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY; if (Math.abs(d) >= 60) { wheelStep(d < 0 ? 1 : -1, px, py); return }
    if (visit) { turnSum += d; if (Math.abs(turnSum) > 60) { wheelStep(turnSum < 0 ? 1 : -1, px, py); turnSum = 0 } return } zoomTo((wish?.s ?? eye.s) * Math.exp(-d * .0065), px, py); clearTimeout(turnTimer); turnTimer = window.setTimeout(snap, 260)
  }, { passive: false })
  addEventListener('keydown', e => { if ((e.target as HTMLElement).tagName === 'SELECT') return; if (e.key.startsWith('Arrow') || /^[wasd]$/.test(e.key)) { held.add(e.key); if (e.key.startsWith('Arrow')) e.preventDefault() } else if (e.key === '+' || e.key === '=') wheelStep(1, SW / 2, SH / 2); else if (e.key === '-') wheelStep(-1, SW / 2, SH / 2); else if (e.key === 'Escape') { if (!$('talk').hidden) hush(); else if (visit) goOut(); else show(null) } else if (e.key === 'Enter' && e.target === document.body) { if (visit) { const p = visit.ground.near(); if (p) talkTo(p) } else if (shown) goIn(shown.place, shown) } })
  addEventListener('keyup', e => held.delete(e.key)); addEventListener('blur', () => held.clear()); addEventListener('resize', () => { const close = eye.s / base(); measure(); eye.s = clamp(close * base(), fit, T * kmax); snap(); if (visit) setNear(visit.k) })
  $('closer').onclick = () => wheelStep(1, SW / 2, SH / 2); $('farther').onclick = () => wheelStep(-1, SW / 2, SH / 2); $('me').onclick = () => { if (visit) { visit.look = null; return } fly(hero, Math.max(eye.s, base() * 2), false, () => { follow = true }) }; $('all').onclick = () => { if (visit) return; fly({ lat: clamp(eye.lat, -35, 35), lon: eye.lon }, fit, false) }
  $('shut').onclick = () => show(null); $('talk-shut').onclick = hush; $('out').onclick = goOut; $('fold').onclick = () => { const on = document.body.classList.toggle('is-folded'); $('fold').setAttribute('aria-expanded', String(!on)) }
  const wait = (days: number) => { const lost = world.pass(days); for (const s of lost) if (s.camp === null || s.place.name) s.lost = world.day; changed(); show(shown); news(lost.length ? `The brambles took ${lost.map(s => label(s)).join(', ')} back.` : days === 1 ? 'A day has passed.' : 'A week has passed.') }
  $('day').onclick = () => wait(1); $('week').onclick = () => wait(7); $<HTMLSelectElement>('pace').onchange = e => { world.pace = Number((e.target as HTMLSelectElement).value); for (const s of world.spots) if (s.ring) s.talked = world.day; world.settle(); changed(); show(shown) }
  let tour = 0; $('land').onclick = () => { const list = ELSEWHERE.filter(p => !world.get(p.id)!.order), next = list[Math.floor(hash2(world.day + tour++, list.length, 77) * list.length)]; if (!next) return; const s = world.get(next.id)!; fly({ lat: s.place.lat - .1, lon: s.place.lon + .27 / Math.cos(s.place.lat * RAD) }, T * Math.max(kmin + 1, Math.round(ratio * 2)), true, () => { world.land(s); follow = true; changed(); show(s); news(`You have come down at ${s.place.name}. Go in, and see who is there.`) }) }
  $('again').onclick = () => { if (!confirm('Start over? The rings and flags of this sketch are forgotten.')) return; try { localStorage.removeItem(KEPT) } catch { /* nothing kept */ } location.reload() }

  // --- The beginning --------------------------------------------------------------------------------------------
  measure(); let kept: { world: string; hero: At } | null = null; if (!query.has('fresh')) try { kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') } catch { kept = null }
  if (kept) try { world.load(kept.world); Object.assign(hero, kept.hero) } catch { kept = null } if (!kept) { const s = world.get(query.get('start') ?? 'copan')!; world.land(s); world.understood(s, 1); hero.lat = s.place.lat - .1; hero.lon = s.place.lon + .32 }
  for (const r of world.rings) r.flare = 0; $<HTMLSelectElement>('pace').value = String(world.pace); if (innerWidth < 700) document.body.classList.add('is-folded'); if (query.has('bare')) document.body.classList.add('bare'); changed(true)
  Object.assign(eye, { lat: 12, lon: hero.lon - 40, s: fit }); want(pageNear(hero.lat, hero.lon)); $('wait').remove(); void REACH; void pageAt; void LINE
  const landing = T * clamp(Math.max(kmin + 1, Math.round(Math.min(SW / 620, SH / 400))), kmin, kmax); if (query.has('at')) { const [lat, lon, s] = query.get('at')!.split(',').map(Number); Object.assign(eye, { lat, lon, s: s || fit }); follow = false } else setTimeout(() => { if (follow || !flight) fly(hero, landing, false, () => { follow = true }) }, query.has('fast') ? 0 : 1100); follow = false
  Object.assign(window, { toy: { world, eye, hero, sheets, fly, goIn, goOut, goInAt, show, changed, clear, push, zoomTo, tick, geoAt, seen, visible: () => visible, visit: () => visit, talkTo, approach, flight: () => flight, sheet: () => sheet, iris: () => iris, busy: () => busy, tap, hit, base, fit: () => fit, stops, news, hoverAt, get follow() { return follow }, set follow(v: boolean) { follow = v } } }); requestAnimationFrame(frame)
}
void start().catch(error => { console.error(error); const w = document.getElementById('wait'); if (w) w.textContent = `This did not work: ${error.message}` })
