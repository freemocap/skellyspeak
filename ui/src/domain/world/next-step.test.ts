import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import { nextGoal } from './economy'
import { nextStep } from './next-step'

const { near_miss: near, onboarding, visits } = worldCatalog.behavioralShaping
const { arrival_steps: steps } = onboarding

/** What a village suggests now, with whatever coins the learner holds. */
function suggested({ snapshot }: ReturnType<typeof createWorldStandIn>, coins = snapshot.coinBalance) {
  const [village] = snapshot.villages
  return nextStep(village, worldCatalog, snapshot.behavioralState.onboardingStep, nextGoal(village, worldCatalog, coins, snapshot.upgradeDiscount))
}
const who = (villager: string) => `village-1:${villager}`

describe('what to do next', () => {
  it('takes a newcomer from the welcome center to a neighbor, the shop and the first improvement', () => {
    const world = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 60 })
    expect(suggested(world)).toEqual({ kind: 'arrive', npcId: who('guide') })
    world.understand(who('guide'))
    expect(suggested(world)).toEqual({ kind: 'meet', npcId: who('greeter-neighbor') })
    world.understand(who('greeter-neighbor'))
    expect(suggested(world)).toEqual({ kind: 'shop', slotId: 'corner-shop' })
    world.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: 'warm-loaf', purchaseMode: 'gesture_assisted', actionId: 'a' } })
    expect(suggested(world)).toMatchObject({ kind: 'build' })
    // Without the coins for it, the way there is a conversation.
    expect(suggested(world, 0)).toMatchObject({ kind: 'meet' })
  })

  it('takes turns between building and whoever that brings', () => {
    const world = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 500, upgradeDiscount: 0 })
    world.understand(who('guide'))
    const at = (coins: number) => { const [village] = world.snapshot.villages; return nextStep(village, worldCatalog, 'completed', nextGoal(village, worldCatalog, coins, 0)) }
    // The neighbors have been there all along; they can wait until the coins are spent.
    expect(at(500)).toMatchObject({ kind: 'build', goal: { archetypeId: 'cafe', short: 0 } })
    expect(at(0)).toEqual({ kind: 'meet', npcId: world.snapshot.villages[0].npcs.find(npc => npc.visits === 0)!.id })
    world.answer('upgrade_building', { input: { villageId: 'village-1', slotId: world.snapshot.villages[0].buildings.find(place => place.archetypeId === 'cafe')!.slotId, actionId: 'a' } })
    expect(at(500)).toEqual({ kind: 'meet', npcId: who('barista') })
    world.understand(who('barista'))
    expect(at(500)).toMatchObject({ kind: 'build' })
  })

  it('says what is missing once that is little and nobody is left to meet', () => {
    const world = createWorldStandIn({ villages: ['oaxaca-valley'] })
    const [{ npcs }] = world.snapshot.villages
    for (const { id } of npcs) world.understand(id)
    const [village] = world.snapshot.villages
    const at = (coins: number) => nextStep(village, worldCatalog, 'completed', nextGoal(village, worldCatalog, coins, 0))
    const { cost } = nextGoal(village, worldCatalog, 0, 0)!
    const nearly = Math.ceil(cost * (1 - near.surface_when_within_percent / 100))
    expect(at(nearly)).toMatchObject({ kind: 'build', goal: { short: cost - nearly } })
    expect(at(nearly - 1)).toMatchObject({ kind: 'talk' })
  })

  it('goes back to a visit that was broken off, and otherwise to whoever knows the learner least', () => {
    const world = createWorldStandIn({ villages: ['oaxaca-valley'] })
    const { npcs } = world.snapshot.villages[0]
    const at = () => nextStep(world.snapshot.villages[0], worldCatalog, 'completed', null)
    const visit = (id: string) => { for (let reply = 0; reply < npcs.find(npc => npc.id === id)!.visitReplies; reply += 1) world.understand(id) }
    for (const { id } of npcs) if (id !== who('home-neighbor')) visit(id)
    world.understand(who('home-neighbor'))
    expect(at()).toEqual({ kind: 'talk', npcId: who('home-neighbor') })
    for (let reply = 1; reply < visits.replies; reply += 1) world.understand(who('home-neighbor'))
    // The guide's visits are shorter, so they bring less friendship.
    expect(at()).toEqual({ kind: 'talk', npcId: who('guide') })
  })

  it('introduces the guide of every new village, however far the learner has got', () => {
    const world = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 500 })
    const [village] = world.snapshot.villages
    expect(nextStep(village, worldCatalog, 'completed', null)).toEqual({ kind: 'arrive', npcId: who('guide') })
    expect(village.npcs.find(npc => npc.role === 'guide')!.visitReplies).toBe(visits.guide_replies)
    expect(steps[0]).toBe('visit_welcome_center')
  })
})
