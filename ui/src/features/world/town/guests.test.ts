import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { seatsIn } from '../../../domain/world/interior'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { homeOfGuest, villagersOf } from '../residents'
import { pitchOf } from '../sound/voices'
import { guestDay, guestsIn, remark } from './guests'

const { regions, open_languages: open } = worldCatalog.regions
const cafe = (tier: number) => {
  const [village] = createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { cafe: tier } }).snapshot.villages
  return { village, slotId: village.buildings.find(entry => entry.archetypeId === 'cafe')!.slotId }
}

describe('the guests of a café', () => {
  it('sit each on a chair of their own, as long as brambles do not have the place', () => {
    for (const [tier, count] of [[0, 0], [1, 4], [3, 6]]) {
      const { village, slotId } = cafe(tier)
      const guests = guestsIn(village, slotId)
      expect(guests.map(({ seat }) => seat)).toEqual(Array.from({ length: count }, (_, seat) => seat))
      expect(guests.every(({ seat }) => seat < seatsIn('cafe'))).toBe(true)
      // Nobody else in the village is one, and none of them lives there.
      expect(villagersOf(village)).toHaveLength(7)
      expect(village.npcs).toHaveLength(7 + count)
      expect(guestsIn(village, village.buildings.find(entry => entry.archetypeId === 'shop')!.slotId)).toEqual([])
    }
  })

  it('stay until late at night', () => {
    const at = (day: number, hour: number) => guestDay(new Date(2026, 11, day, hour))
    expect(at(27, 23)).toBe(at(27, 5))
    expect(at(28, 3)).toBe(at(27, 5))
    expect(at(28, 5)).not.toBe(at(27, 5))
  })

  it('sound like the people they are at home', () => {
    const { village } = cafe(1)
    for (const npc of village.npcs.filter(({ guest }) => guest)) {
      const home = homeOfGuest(worldCatalog, npc)!
      const person = home.residents.find(({ name }) => name === npc.displayName)!
      const same = { ...village, regionId: home.id, languageId: home.default_language, varietyId: home.default_variety }
      expect(pitchOf(worldCatalog, village, npc)).toBe(pitchOf(worldCatalog, same, { ...npc, guest: null, templateNpcId: person.villager }))
    }
    expect(homeOfGuest(worldCatalog, villagersOf(village)[0])).toBeUndefined()
  })

  it.each(open)('say only what stands in the first words, one after the other: %s', language => {
    const { default_variety: variety } = regions.find(region => region.default_language === language)!
    const phrases = phrasesFor(worldCatalog.phrasebook, language, variety)!
    for (const count of [1, 2, 3, 4, 5, 6]) for (let nth = 0; nth < 40; nth += 1) {
      const said = remark(nth, count, phrases)
      expect(said?.phrase.text, `${nth}`).toBeTruthy()
      expect(said!.guest).toBeLessThan(count)
      // What comes back comes from somebody else, wherever there is somebody.
      if (nth % 2 === 1 && count > 1) expect(said!.guest).not.toBe(remark(nth - 1, count, phrases)!.guest)
    }
  })
})
