import { DIFFICULTY_LEVELS, type VillageView, type WorldCatalog, type WorldRegion } from '../../../generated/contracts'

/** Where the learner comes from: a village where everybody speaks the language they read the app in. */
export const homeRegion = ({ regions: { regions } }: WorldCatalog, locale: string): WorldRegion =>
  regions.find(region => region.default_language === locale) ?? regions[0]

/** People live well there: every place has been improved once. */
const TIER = 2

/** That village as a view like any other, though nothing about it is kept anywhere: everything is
 * open, and everybody is free to walk about. */
export function homeVillage(catalog: WorldCatalog, region: WorldRegion): VillageView {
  const { templates, villagers, location_archetypes: places } = catalog.templates
  const template = templates.find(entry => entry.id === region.default_template)!
  return {
    id: `home:${region.id}`, regionId: region.id, templateId: template.id, name: region.label, kind: 'village', seed: 1, languageId: region.default_language, varietyId: region.default_variety,
    globeLat: region.coordinates.lat, globeLon: region.coordinates.lon, look: region.look, timeZone: region.time_zone, difficulty: DIFFICULTY_LEVELS[0], nextDifficulty: null, flavor: {}, createdAt: '', lastVisitedAt: '', revision: 1,
    awake: true, loosened: 0, wishes: [],
    buildings: template.layout_slots.map(({ slot_id: slotId, archetype_id: archetypeId }) => {
      const { thorns } = places.find(place => place.id === archetypeId)!
      return { slotId, archetypeId, tier: TIER, cleared: thorns, thorns, customName: null, updatedAt: '' }
    }),
    npcs: template.starter_npcs.map(({ id, slot_id: slotId, personality_seed: personalitySeed }) => {
      const person = region.residents.find(resident => resident.villager === id)!
      return {
        id, slotId, templateNpcId: id, role: villagers.find(entry => entry.id === id)!.role, displayName: person.name, romanizedName: person.romanized_name, look: person.look, personalitySeed,
        contactId: null, friendshipXp: 0, hearts: 0, free: true, withinReach: true, asks: false, clears: null, storyHooks: [], lastVisitedAt: null, visits: 1,
        talk: { scene: '', inside: false, shows: [], firstLine: null, answers: [], wares: [], asksForWares: false, open: false, replies: 0, understood: 0 }, room: null,
      }
    }),
  }
}

/** The morning after, by the sun over that village, on the day it is now. */
export function morningAt(region: WorldRegion, now: Date): Date {
  const noon = 12 - region.coordinates.lon / 15
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + (noon - 2) * 3_600_000)
}
