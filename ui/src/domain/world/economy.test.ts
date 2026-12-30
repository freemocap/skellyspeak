import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import { askingPrice, nextGoal, nextUpgrade, openPlaces } from './economy'

const { behavioralShaping: policy, templates } = worldCatalog
const archetype = (id: string) => templates.location_archetypes.find(entry => entry.id === id)!
const village = (tiers: Record<string, number>, asleep = false) => createWorldStandIn({ regionId: 'oaxaca-valley', tiers, asleep }).snapshot.villages[0]

describe('prices', () => {
  it('are lower for whoever asks, and never nothing', () => {
    expect(askingPrice(policy, 15)).toBe(8)
    expect(askingPrice(policy, 1)).toBe(1)
  })

  it('come one stage at a time, and only for what no thorns have', () => {
    const place = (tier: number) => ({ slotId: 'here', archetypeId: 'shop', tier, cleared: 0, thorns: 6, customName: null, updatedAt: '' })
    expect(nextUpgrade(place(0), archetype('shop'))).toBeNull()
    expect(nextUpgrade(place(1), archetype('shop'))).toMatchObject({ cost: 125 })
    expect(nextUpgrade(place(3), archetype('shop'))).toBeNull()
  })
})

describe('the improvement to aim for', () => {
  it('is the cheapest that can be paid for, or else the nearest', () => {
    const built = village({ plaza: 2, shop: 2, home: 1, welcome: 2 })
    expect(nextGoal(built, worldCatalog, 130)).toMatchObject({ archetypeId: 'home', short: 0 })
    expect(nextGoal(built, worldCatalog, 20)).toMatchObject({ archetypeId: 'home', short: 100 })
  })

  it('waits until the square is open, and never names a place that thorns have', () => {
    expect(nextGoal(village({}, true), worldCatalog, 900)).toBeNull()
    const goal = nextGoal(village({ plaza: 3, shop: 3, home: 3, welcome: 3 }), worldCatalog, 900)
    expect(goal).toBeNull()
  })

  it('is a gym on an empty lot, but not where the language has one already', () => {
    const [here] = createWorldStandIn({ regionId: 'oaxaca-valley', instead: 'lot' }).snapshot.villages, { price } = policy.gym
    expect(nextGoal(here, worldCatalog, price, false)).toMatchObject({ slotId: 'north-garden', archetypeId: 'gym', tierName: 'Gym', cost: price, short: 0 })
    expect(nextGoal(here, worldCatalog, price - 5, false)).toMatchObject({ archetypeId: 'gym', short: 5 })
    expect(nextGoal(here, worldCatalog, price)?.archetypeId).not.toBe('gym')
  })
})

it('counts the places that are open', () => {
  expect(openPlaces(village({}, true))).toEqual({ open: 1, all: 7 })
  expect(openPlaces(village({}))).toEqual({ open: 4, all: 7 })
  // Where a village has empty lots, nobody has to be got out of those.
  const { buildings } = village({}, true)
  expect(openPlaces({ buildings: buildings.map((place, nth) => nth > 4 ? { ...place, archetypeId: 'lot', tier: 1 } : place) })).toEqual({ open: 1, all: 5 })
})
