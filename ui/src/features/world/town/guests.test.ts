import { describe, expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { seatsIn } from '../../../domain/world/interior'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { greetingOf, guestsAt, remark } from './guests'

const NOON = new Date('2026-07-01T12:00:00Z')
const { regions, open_languages: open } = worldCatalog.regions
const cafe = (regionId: string, tier: number) => {
  const [village] = createWorldStandIn({ villages: [regionId], tiers: { cafe: tier } }).snapshot.villages
  return { village, place: village.buildings.find(entry => entry.archetypeId === 'cafe')! }
}
const guests = (regionId: string, { tier = 1, now = NOON } = {}) => { const { village, place } = cafe(regionId, tier); return guestsAt('cafe', place, village, worldCatalog, now) }
const homeOf = (name: string) => regions.find(region => region.residents.some(person => person.name === name))!

describe('the guests of a café', () => {
  it('are from elsewhere: two who speak the language of the village, and others who are learning it', () => {
    for (const { id, default_language: language } of regions.filter(region => open.includes(region.default_language))) {
      const homes = guests(id).map(({ name }) => homeOf(name))
      expect(homes).toHaveLength(4)
      expect(homes.map(home => home.id)).not.toContain(id)
      expect(homes.map(home => home.default_language === language)).toEqual([true, true, false, false])
      // Everybody is from somewhere else, as far as that is possible.
      expect(new Set(homes.slice(2).map(home => home.id)).size).toBe(2)
    }
  })

  it('stay a while, and are others later', () => {
    const later = (minutes: number) => guests('oaxaca-valley', { now: new Date(NOON.getTime() + minutes * 60_000) }).map(({ name }) => name)
    expect(later(1)).toEqual(later(0))
    expect(later(300)).not.toEqual(later(0))
  })

  it('are more, the more there is to the café, as long as there are chairs', () => {
    const counts = [1, 2, 3].map(tier => guests('oaxaca-valley', { tier }).length)
    expect(counts).toEqual([...counts].sort((one, other) => one - other))
    expect(new Set(counts).size).toBe(3)
    expect(counts.at(-1)).toBeLessThanOrEqual(seatsIn('cafe'))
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
    for (let guest = 0; guest < seatsIn('cafe'); guest += 1) expect(greetingOf(guest, phrases)?.text).toBeTruthy()
  })
})
