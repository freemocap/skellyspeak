import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { INTERIOR, layInterior, ROOMED, seatsIn } from '../../../domain/world/interior'
import { TILE } from '../../../domain/world/town'
import { choicePicture, wishPicture } from './choices'
import { dish } from './dishes'
import { itemIcon } from './icons'
import { interior } from './interiors'
import { CLEAR } from './palette'

const { regions, open_languages: open } = worldCatalog.regions
const people = regions.flatMap(region => region.residents).map(({ look }, seat) => ({ id: `guest ${seat}`, seat, look }))
const looks = regions.filter(region => open.includes(region.default_language)).map(region => region.look)

describe('the rooms', () => {
  it.each(ROOMED.map(role => [role] as const))('have a floor, walls and everything that belongs in them: %s', role => {
    for (const look of looks) for (const night of [false, true]) {
      const guests = people.slice(0, seatsIn(role))
      const laid = layInterior(role, { goods: ['warm-loaf'], props: ['box'], cat: role === 'home', served: ['coffee', 'bread'], guests })
      const { land, items } = interior(role, laid, { look, seed: 3, night, goods: [itemIcon('warm-loaf', 'food')] }, { cat: 'black', guests })
      expect([land.width, land.height]).toEqual([INTERIOR.width * TILE, INTERIOR.height * TILE])
      expect(land.data.includes(CLEAR)).toBe(false)
      expect(items).toHaveLength(laid.fittings.length)
      for (const { key, frames: [art] } of items) expect(art.data.some(tone => tone !== CLEAR), key).toBe(true)
      // Farthest from the viewer first.
      expect(items.map(item => item.depth)).toEqual(items.map(item => item.depth).sort((a, b) => a - b))
    }
  })
})

describe('what the café serves', () => {
  it('has a picture for everything on its menu, each its own', () => {
    const dishes = worldCatalog.templates.menu.map(({ phrase }) => dish(phrase))
    for (const art of dishes) expect(art?.data.some(tone => tone !== CLEAR)).toBe(true)
    expect(new Set(dishes.map(art => String(art!.data))).size).toBe(dishes.length)
    expect(dish('spaceship')).toBeNull()
  })
})

describe('what can be chosen', () => {
  const { phrases } = worldCatalog.phrasebook

  it('has a picture for every word there is to choose from', () => {
    for (const { id, group } of phrases) if (group === 'choosing') expect(choicePicture(id), id).not.toBeNull()
    expect(choicePicture('yes')).toBeNull()
  })

  it('looks like itself in the village afterward', () => {
    const wishes: Record<string, string[]> = { square: ['flowers', 'lights', 'music'], awning: ['red', 'blue', 'green'], cat: ['black', 'white', 'orange'], sign: ['coffee', 'chocolate', 'ice-cream'], vane: ['rooster', 'fish', 'star'], bed: ['corn', 'tomatoes', 'flowers'] }
    for (const [wish, options] of Object.entries(wishes)) for (const option of options) expect(wishPicture(wish, option), `${wish}: ${option}`).not.toBeNull()
    expect(wishPicture('awning', 'plaid')).toBeNull()
  })
})
