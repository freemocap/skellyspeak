import { expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { UI_LOCALE_METADATA } from '../../../domain/localization'
import { sunHeight } from '../../../domain/world/sun'
import { homeRegion, homeVillage, morningAt } from './home'

it('has somewhere to come from for everybody, where people speak the language they read the app in', () => {
  for (const locale of Object.keys(UI_LOCALE_METADATA)) expect(homeRegion(worldCatalog, locale).default_language).toBe(locale)
})

it('is a village where every place is open and everybody is free, by their own names', () => {
  for (const locale of Object.keys(UI_LOCALE_METADATA)) {
    const region = homeRegion(worldCatalog, locale)
    const { awake, buildings, npcs, languageId } = homeVillage(worldCatalog, region)
    expect(awake).toBe(true)
    expect(languageId).toBe(locale)
    expect(buildings).toHaveLength(7)
    expect(buildings.every(({ tier, cleared, thorns }) => tier > 0 && cleared === thorns)).toBe(true)
    expect(npcs.every(({ free, withinReach }) => free && withinReach)).toBe(true)
    expect(npcs.map(npc => npc.displayName).sort()).toEqual(region.residents.map(person => person.name).sort())
    expect(npcs.filter(npc => npc.role === 'neighbor').length).toBeGreaterThan(0)
  }
})

it('is looked at in the morning, whatever time it is', () => {
  for (const locale of Object.keys(UI_LOCALE_METADATA)) for (const now of ['2026-06-21T02:00:00Z', '2026-12-21T23:00:00Z']) {
    const region = homeRegion(worldCatalog, locale)
    const morning = morningAt(region, new Date(now))
    const { lat, lon } = region.coordinates
    expect(sunHeight(lat, lon, morning), locale).toBeGreaterThan(8)
    // The sun is still on its way up.
    expect(sunHeight(lat, lon, new Date(morning.getTime() + 1_800_000)), locale).toBeGreaterThan(sunHeight(lat, lon, morning))
  }
})
