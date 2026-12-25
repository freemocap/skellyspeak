import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { sequence } from '@domain/noise'
import { SIGHTS_HERE, VILLAGES } from '../central-america'
import { cellAt, kmTo, unpackGlobe } from '../world/earth'
import { World, toward, type Place, type Spot } from '../world/model'
import { settle } from '../world/settle'
/** The rules, played at random, with the one question that matters: does anything somebody does ever take land away? */
export default () => {
  const globe = unpackGlobe(new Uint8Array(inflateRawSync(readFileSync('world/globe.bin')))), taken = [...VILLAGES, ...SIGHTS_HERE]
  const places: Place[] = [...taken.map(p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, village: !p.icon, icon: p.icon ?? null, known: p.known, who: p.who, gives: p.gives, landing: false })), ...settle(globe, taken).map(f => ({ ...f, name: f.id, village: !f.icon, known: '', who: '', gives: '', landing: false }))]
  const out = { rounds: 0, steps: 0, flags: 0, landWasTaken: 0, stuck: 0, split: 0, losses: 0, notOne: 0, merged: 0, wrongAfterSaving: 0, sawNew: 0 }, started = performance.now(), sight: number[] = []
  for (let round = 0; round < 60 && performance.now() - started < 40000; round++) {
    const random = sequence(round * 77 + 5), pick = <X>(list: readonly X[]) => list[Math.floor(random() * list.length)], world = new World(places), first = round < 42 ? world.spots[round] : pick(world.spots.slice(42)); out.rounds++
    // Points all around, asked before and after everything that is done.
    const probes = Array.from({ length: 260 }, () => { const a = random() * 7, r = random() * 1100; return { lat: Math.max(-80, Math.min(80, first.place.lat + Math.sin(a) * r / 111)), lon: first.place.lon + Math.cos(a) * r / 111 / Math.max(.2, Math.cos(first.place.lat * Math.PI / 180)) } })
    const field = () => probes.map(p => world.inside(p).much), act = (what: () => void) => { const before = field(), rings = world.rings.length; what(); const after = field(); if (before.some((v, i) => after[i] < v - 1e-9)) out.landWasTaken++; if (world.rings.length < rings) out.merged++; out.steps++ }
    const tangled = () => world.near(first.place, 1400).filter(s => !s.free && s.camp === null && world.seen(s))
    act(() => world.land(first)); act(() => world.understood(first, 1))
    for (let step = 0; step < 34; step++) {
      const next = tangled(); sight.push(next.length); const before = next.length
      if (next.length && random() < .62) act(() => world.understood(pick(next), 1))
      else {
        // Go into the wilderness, at the edge or right out in the brambles, and meet one to three people there.
        const from = pick(world.holding), to = { lat: from.place.lat + (random() - .5) * 8, lon: from.place.lon + (random() - .5) * 8 }; let at = toward(from.place, to, (from.goal + random() * 7) * 15); for (let k = 0; k < 40 && !globe.ground[cellAt(at.lat, at.lon)]; k++) at = toward(from.place, { lat: from.place.lat + (random() - .5) * 8, lon: from.place.lon + (random() - .5) * 8 }, (from.goal + random() * 6 - 5) * 15)
        if (!globe.ground[cellAt(at.lat, at.lon)]) continue; const flag = world.plant({ lat: +at.lat.toFixed(2), lon: +at.lon.toFixed(2) }, step); for (let n = 1 + Math.floor(random() * 3); n > 0; n--) act(() => world.understood(flag, 3, String(n), 0)); out.flags++; if (tangled().length > before) out.sawNew++
      }
      if (random() < .3) act(() => world.talked(pick(world.holding).place))
    }
    const kept = world.save(), other = new World(places); other.load(kept); if (other.save() !== kept || other.rings.length !== world.rings.length || probes.some(p => Math.abs(other.inside(p).much - world.inside(p).much) > 1e-9)) out.wrongAfterSaving++
    // Then leave it alone.
    for (let n = 0; n < 40; n++) { const before = world.holding.length, rings = world.rings.length; let gone: Spot[] = [], days = 0; while (!gone.length && days++ < 9) gone = world.pass(1); if (!gone.length) break; out.losses += gone.length; if (gone.length > rings) out.notOne++; if (world.rings.length > rings) out.split++; if (world.holding.length !== before - gone.length) out.notOne++ }
    if (!world.spots.some(s => s.heart && s.goal > 0)) out.stuck++
  }
  sight.sort((a, b) => a - b); console.log(JSON.stringify(out)); console.log(`in sight and tangled: least ${sight[0]}, middle ${sight[sight.length >> 1]}, most ${sight[sight.length - 1]}; none at all ${sight.filter(n => n === 0).length} of ${sight.length} times; ${Math.round(performance.now() - started)} ms`); void kmTo
}
