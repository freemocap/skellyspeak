import { describe, expect, it } from 'vitest'
import { KM } from '../../../domain/world/land'
import { projectOverlandWorld } from './project'
import { OverlandWorld, REACH, toward, wayTo, type OverlandPlace } from './state'

const samplePlaces: OverlandPlace[] = [
  { id: 'copan', name: 'Copán', lat: 14.84, lon: -89.14, village: true, icon: null, known: 'signs carved in stone', who: 'a stone carver', gives: 'guide', landing: false },
  { id: 'la-esperanza', name: 'La Esperanza', lat: 14.31, lon: -88.18, village: true, icon: null, known: 'potatoes', who: 'a seller', gives: 'potatoes', landing: false },
  { id: 'cave', name: 'The glowing cave', lat: 14.95, lon: -86.0, village: false, icon: 'cave', known: 'glowing light', who: 'a guide', gives: 'stone', landing: false },
  { id: 'barichara', name: 'Barichara', lat: 6.64, lon: -73.22, village: true, icon: null, known: 'yellow stone', who: 'a mason', gives: 'stone', landing: true },
]

describe('overland state', () => {
  it('expands rings, brings nearby places into sight, and decays outermost places first', () => {
    const world = new OverlandWorld(samplePlaces)
    const copan = world.get('copan')!
    const esperanza = world.get('la-esperanza')!
    const cave = world.get('cave')!

    world.land(copan)
    expect(copan.goal).toBe(REACH.landing)
    expect(copan.heart).toBe(true)

    world.understood(copan, 1)
    expect(copan.free).toBe(true)
    expect(copan.goal).toBe(REACH.village)
    // La Esperanza is ~119 km away (< 180 - 13.5 = 166.5 km), so it comes into sight
    expect(world.seen(esperanza)).toBe(true)
    // Cave is ~338 km away, not in sight yet
    expect(world.seen(cave)).toBe(false)

    // Tell about cave -> becomes a question mark
    const told = world.tell(copan.place, 'Stone carver', 'Copán', (s, dir) => `${dir} lies ${s.place.name}`)
    expect(told).toBe(cave)
    expect(cave.told?.by).toBe('Stone carver')
    expect(world.short(cave.place)?.km).toBeGreaterThan(100)

    // Free La Esperanza -> joins Copán's ring
    world.understood(esperanza, 1)
    expect(world.rings).toHaveLength(1)
    expect(world.rings[0].members).toHaveLength(2)

    // Pass 8 days with pace=7 -> La Esperanza falls, heart Copán never falls
    const lost = world.pass(8)
    expect(lost).toEqual([esperanza])
    expect(esperanza.free).toBe(false)
    expect(copan.free).toBe(true)

    // Pass another 30 days -> heart still stands
    expect(world.pass(30)).toEqual([])
    expect(copan.free).toBe(true)
  })

  it('computes cardinal bearings and intermediate points cleanly', () => {
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 16, lon: -89 })).toBe('north')
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 14, lon: -86 })).toBe('east')
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 16, lon: -87 })).toBe('northeast')
    const mid = toward({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }, 111.2)
    expect(Math.abs(mid.lon)).toBeCloseTo(180, 0)
  })

  it('preserves Rust partial-reply camp reach and animates from previous reach with a ring flare', () => {
    const snap = {
      paceDays: 7,
      rings: [{ heartId: 'flag-1', members: ['flag-1'], lastTalkedAt: '2026-06-21T18:00:00Z' }],
      places: [{
        id: 'flag-1',
        name: 'The standing door',
        kind: 'flag',
        lat: 18.98,
        lon: -91.11,
        status: 'free',
        free: true,
        heart: true,
        order: 1,
        reachKm: 115,
        done: 1,
        castTotal: 3,
        knownFor: '',
        icon: 'flag',
        who: '',
        gives: '',
        tale: null,
        landing: false,
        languages: [],
        told: null,
        lostAt: null,
        villageId: 'v-flag-1',
      }],
    }
    const prev = new Map([['flag-1', 45]])
    const world = projectOverlandWorld(snap, new Date('2026-06-21T18:00:00Z'), prev)
    const flag = world.get('flag-1')!
    expect(flag.goal).toBeCloseTo(115 / KM, 5)
    expect(flag.r).toBeCloseTo(45 / KM, 5)
    expect(flag.ring?.flare).toBe(1)
  })
})
