import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import type { LocationRole } from '../../../generated/contracts'
import { itemIcon } from './icons'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'
import { ROOM, SEAT, SPOT, room } from './rooms'

const { regions } = worldCatalog.regions
const goods = worldCatalog.templates.shop_items.map(item => itemIcon(item.id, item.category))
const ROLES: LocationRole[] = ['welcome', 'plaza', 'shop', 'home', 'cafe', 'workshop', 'garden']
const at = (art: Sprite, x: number, y: number) => art.data[y * art.width + x]

it('fills the top of the chat window until that puts the picture beside the words, at 600', () => {
  expect(ROOM.width * 2).toBeGreaterThanOrEqual(600)
})

describe.each(regions.map(region => [region.id, region] as const))('the rooms of %s', (_, { look }) => {
  it.each(ROLES)('are whole, by day and by night: %s', role => {
    const pictures = [false, true].map(night => room(role, { look, seed: 7, night, goods: role === 'shop' ? goods : [] }))
    for (const { back, front } of pictures) {
      for (const art of [back, front]) expect([art.width, art.height]).toEqual([ROOM.width, ROOM.height])
      // Nothing of the page shows through, from the ceiling to the floor.
      for (let y = 0; y < ROOM.height; y += 1) for (let x = 0; x < ROOM.width; x += 1) if (at(back, x, y) === CLEAR && at(front, x, y) === CLEAR) throw new Error(`${role}: a hole at ${x},${y}`)
      // Whoever is there can be seen, and in the shop there is a place to put down what was asked for.
      expect(at(front, SEAT, 24)).toBe(CLEAR)
      if (role === 'shop') for (let x = SPOT.x + 4; x < SPOT.x + 16; x += 1) expect(at(front, x, SPOT.y + 8), `at ${x}`).toBe(CLEAR)
    }
    // The shop and the café have nothing to look outside through.
    if (role !== 'shop' && role !== 'cafe') expect(pictures[0].back.data.some((tone, index) => tone !== pictures[1].back.data[index])).toBe(true)
  })
})
