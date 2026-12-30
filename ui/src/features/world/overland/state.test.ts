import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { KM } from '../../../domain/world/land'
import { projectOverlandWorld } from './project'
import { OverlandWorld, acrossOf, citySize, wayTo, type OverlandPlace } from './state'

const village = (id: string, lat: number, lon: number): OverlandPlace => ({ id, name: id, lat, lon, village: true, icon: null, known: '', who: '', gives: '', landing: false })

describe('overland state', () => {
  it('joins lands that touch each other into one ring, which fades with the days nobody talks there', () => {
    const world = new OverlandWorld([village('copan', 14.84, -89.14), village('la-esperanza', 14.31, -88.18), village('barichara', 6.64, -73.22)])
    const [copan, esperanza, barichara] = ['copan', 'la-esperanza', 'barichara'].map(id => world.get(id)!)
    for (const [spot, order] of [[copan, 1], [esperanza, 2], [barichara, 3]] as const) Object.assign(spot, { free: true, goal: 12, order, talked: 1 })
    copan.heart = true
    world.settle()
    expect(world.rings.map(ring => [ring.heart.place.id, ring.members.length])).toEqual([['copan', 2], ['barichara', 1]])
    expect(esperanza.ring).toBe(copan.ring)
    expect(world.fresh(copan.ring)).toBe(1)
    world.day = 5
    expect(world.fresh(copan.ring)).toBeCloseTo(0.5, 5)
    // For whoever wants to be left in peace, nothing ever fades.
    world.pace = 0
    expect(world.fresh(copan.ring)).toBe(1)
  })

  it('gives a place more light the more people live there, and every place some', () => {
    const across = (people: number | null, landing = false) => acrossOf({ ...village('one', 0, 0), people: people ?? undefined, landing })
    const lights = [null, 100, 1000, 5000, 11_000, 37_000].map(people => across(people))
    expect(lights).toEqual([...lights].sort((a, b) => a - b))
    expect([new Set(lights.slice(1)).size, lights[0]]).toEqual([5, 3])
    // Four times the people make it about twice as wide, so that Tokyo is a disc and no spot.
    expect(across(37_000)).toBeGreaterThanOrEqual(14)
    // Where somebody can begin there is always one that they see.
    expect(across(null, true)).toBeGreaterThan(across(100))
  })

  it('finds what is near across the line where the days change', () => {
    const world = new OverlandWorld([village('suva', -18.1, 178.4), village('apia', -13.8, -171.8), village('lima', -12, -77)])
    expect(world.near({ lat: -17, lon: 179.5 }, 1300).map(({ place }) => place.id)).toEqual(['suva', 'apia'])
  })

  it('names the way from one place to another', () => {
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 16, lon: -89 })).toBe('north')
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 14, lon: -86 })).toBe('east')
    expect(wayTo({ lat: 14, lon: -89 }, { lat: 16, lon: -87 })).toBe('northeast')
  })

  it('has every place in the world on it from the start, the largest cities first', () => {
    const world = projectOverlandWorld(worldCatalog.places, worldCatalog.regions.regions, { paceDays: 7, rings: [], places: [] }, new Date('2026-06-21T18:00:00Z'))
    expect(world.spots).toHaveLength(worldCatalog.places.length)
    const largest = worldCatalog.places.find(place => place.kind === 'city')!
    expect(world.get(largest.id)!.place.city).toBe(0)
    expect(world.weight(world.get(largest.id)!)).toBe(5)
    const authored = worldCatalog.places.find(place => place.landing)!
    expect(world.weight(world.get(authored.id)!)).toBeCloseTo(2.4)
    expect(new Set(world.spots.map(spot => world.look(spot)))).toEqual(new Set(['caught']))
    // One that somebody has been understood in stands out before all others.
    world.get(authored.id)!.free = true
    expect(world.look(world.get(authored.id)!)).toBe('free')
    expect(world.weight(world.get(authored.id)!)).toBe(9)
  })

  it('knows the capitals, and draws each of them as large as it is', () => {
    const world = projectOverlandWorld(worldCatalog.places, worldCatalog.regions.regions, { paceDays: 7, rings: [], places: [] })
    const place = (name: string) => world.spots.find(spot => spot.place.name === name)!.place
    expect(['Paris', 'Canberra', 'Funafuti', 'New York', 'South Pole'].map(name => place(name).capital)).toEqual([true, true, true, false, false])
    expect(['Tokyo', 'Paris', 'Canberra', 'Funafuti'].map(name => citySize(place(name)))).toEqual([5, 5, 1, 0])
    // Nobody lives at a station, and still it is there before any village of the same size.
    expect(world.weight(world.spots.find(spot => spot.place.name === 'McMurdo')!)).toBeCloseTo(2.4)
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
        range: null,
        lostAt: null,
        villageId: 'v-flag-1',
      }],
    }
    const prev = new Map([['flag-1', 45]])
    const world = projectOverlandWorld([], [], snap, new Date('2026-06-21T18:00:00Z'), prev)
    const flag = world.get('flag-1')!
    expect(flag.goal).toBeCloseTo(115 / KM, 5)
    expect(flag.r).toBeCloseTo(45 / KM, 5)
    expect(flag.ring?.flare).toBe(1)
  })

  it('knows what there is to play in a town, and what its reach is made of', () => {
    const { snapshot: { overland } } = createWorldStandIn({ villages: ['oaxaca-valley+gym', 'san-cristobal'] })
    const world = projectOverlandWorld(worldCatalog.places, worldCatalog.regions.regions, overland)
    const [oaxaca, other] = ['oaxaca-valley', 'san-cristobal'].map(id => world.get(id)!)
    expect([oaxaca.games, other.games, world.get('city-paris')!.games]).toEqual([['gym'], [], []])
    expect(oaxaca.range).toBe(overland.places.find(({ id }) => id === 'oaxaca-valley')!.range)
    expect(oaxaca.goal).toBeGreaterThan(other.goal)
    expect(world.get('city-paris')!.range).toBeNull()
  })
})
