import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import type { VillageNpcView, VillageView } from '../../generated/contracts'
import type { Goal } from './economy'
import { nextStep } from './next-step'

const village = (options: { tiers?: Record<string, number>; asleep?: boolean } = {}) => createWorldStandIn({ regionId: 'oaxaca-valley', ...options }).snapshot.villages[0]
/** The same village with something changed about the people in it. */
const but = (from: VillageView, changes: Record<string, Partial<VillageNpcView>>): VillageView =>
  ({ ...from, npcs: from.npcs.map(npc => ({ ...npc, ...changes['*'], ...changes[npc.templateNpcId] })) })
const met = { visits: 1, asks: false }
const goal: Goal = { slotId: 'neighbor-home', archetypeId: 'home', tierName: 'Family house', cost: 120, short: 0 }
const who = (step: ReturnType<typeof nextStep>, from: VillageView) => step?.kind === 'talk' ? from.npcs.find(npc => npc.id === step.npcId)!.templateNpcId : step?.kind

describe('what to do next', () => {
  it('is to walk up to the guide, and then to whoever is calling from the square', () => {
    const asleep = village({ asleep: true })
    expect(who(nextStep(asleep, worldCatalog, 'visit_welcome_center', null), asleep)).toBe('guide')
    const greeted = but(asleep, { guide: met })
    expect(who(nextStep(greeted, worldCatalog, 'greet_neighbor', null), greeted)).toBe('greeter-neighbor')
  })

  it('is to finish what was begun, and to decide what somebody wants decided, before anything else', () => {
    const here = but(village(), { '*': met, shopkeeper: { ...met, asks: true } })
    expect(who(nextStep(here, worldCatalog, 'visit_shop_and_buy', goal), here)).toBe('shopkeeper')
    const { talk } = here.npcs.find(npc => npc.templateNpcId === 'gardener')!
    const broken = but(here, { gardener: { ...met, talk: { ...talk, open: true } } })
    expect(who(nextStep(broken, worldCatalog, 'completed', goal), broken)).toBe('gardener')
    // So does one that was begun inside.
    const within = but(here, { 'home-neighbor': { ...met, room: { ...talk, inside: true, open: true } } })
    expect(who(nextStep(within, worldCatalog, 'completed', goal), within)).toBe('home-neighbor')
  })

  it('is a look at the shop, once, and whatever there are coins for', () => {
    const here = but(village(), { '*': met })
    expect(nextStep(here, worldCatalog, 'visit_shop_and_buy', goal)).toEqual({ kind: 'shop', slotId: 'corner-shop' })
    expect(nextStep(here, worldCatalog, 'completed', goal)).toEqual({ kind: 'build', goal })
  })

  it('is the place where the fewest thorns are left', () => {
    const here = but(village(), { '*': met })
    expect(who(nextStep(here, worldCatalog, 'completed', { ...goal, short: 1 }), here)).toBe('barista')
    const nearly = { ...here, buildings: here.buildings.map(place => place.archetypeId === 'garden' ? { ...place, cleared: 9 } : place) }
    expect(who(nextStep(nearly, worldCatalog, 'completed', null), nearly)).toBe('gardener')
  })

  it('is an improvement within sight, or whoever knows the learner least, once no thorns are left', () => {
    const free = but(village({ tiers: { cafe: 1, workshop: 1, garden: 1 } }), { '*': { ...met, hearts: 2 }, artisan: { ...met, hearts: 1 } })
    expect(nextStep(free, worldCatalog, 'completed', { ...goal, short: 40 })).toEqual({ kind: 'build', goal: { ...goal, short: 40 } })
    expect(who(nextStep(free, worldCatalog, 'completed', { ...goal, short: 90 }), free)).toBe('artisan')
  })
})
