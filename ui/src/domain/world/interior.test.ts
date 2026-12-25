import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { DOORWAY, guestId, hasRoom, layInterior, ROOMED, seatsIn } from './interior'
import { canStand } from './town'
import { newWalker, sendTo, standAt } from './walker'

const goods = worldCatalog.templates.shop_items.slice(0, 4).map(item => item.id)
const known = new Set(worldCatalog.phrasebook.things.map(thing => thing.id))

describe.each(ROOMED.map(role => [role] as const))('the room of the %s', role => {
  const guests = Array.from({ length: seatsIn(role) }, (_, nth) => guestId(nth))
  const laid = layInterior(role, { goods: role === 'shop' ? goods : [], props: ['box', 'letter', 'glass'], cat: role === 'home', guests: guests.length })

  it('can be walked all over, from the door to everything in it', () => {
    const { map, entry, meet, keeper } = laid
    for (const tile of [map.arrival, entry, meet, keeper]) expect(canStand(map, tile.x, tile.y)).toBe(true)
    for (const { slotId, stop } of map.plots) {
      expect(canStand(map, stop.x, stop.y), slotId).toBe(true)
      expect(sendTo(map, newWalker(map.arrival, 80), stop), slotId).toBe(true)
    }
    expect(map.plots.at(-1)!.slotId).toBe(DOORWAY)
  })

  it('has a word for everything that can be walked up to', () => {
    for (const { id } of laid.named) expect(known.has(id) || goods.includes(id) || guests.includes(id), id).toBe(true)
    const ids = laid.named.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps something between whoever works there and a visitor', () => {
    const { map, meet, keeper } = laid
    expect(meet.y - keeper.y).toBe(2)
    expect(canStand(map, keeper.x, keeper.y + 1)).toBe(false)
    expect(standAt(meet).y).toBeGreaterThan(standAt(keeper).y)
  })
})

it('only what has walls has a room', () => {
  expect(hasRoom('plaza')).toBe(false)
  expect(hasRoom('garden')).toBe(false)
  expect(hasRoom('shop')).toBe(true)
})

describe('the tables of the café', () => {
  it('seat whoever is there, each by themselves, looking at the table', () => {
    const sitting = (guests: number) => layInterior('cafe', { guests }).fittings.filter(({ kind }) => kind === 'guest')
    expect(sitting(0)).toEqual([])
    expect(sitting(3).map(({ of }) => of)).toEqual(['guest-0', 'guest-1', 'guest-2'])
    const all = sitting(99)
    expect(all).toHaveLength(seatsIn('cafe'))
    expect(new Set(all.map(({ x, y }) => `${x} ${y}`)).size).toBe(all.length)
    const tables = layInterior('cafe').fittings.filter(({ kind }) => kind === 'round-table')
    for (const { x, y, flip } of all) {
      const [table] = tables.sort((one, other) => Math.hypot(one.x - x, one.y - y) - Math.hypot(other.x - x, other.y - y))
      expect(table.x < x).toBe(flip)
    }
  })

  it('leave the counter to what the learner has ordered, the last of it nearest', () => {
    const served = (...of: string[]) => layInterior('cafe', { served: of }).fittings.filter(({ kind }) => kind === 'served').sort((one, other) => other.x - one.x).map(({ of }) => of)
    expect(served('coffee')).toEqual(['coffee'])
    expect(served('coffee', 'bread', 'tea')).toEqual(['tea', 'bread'])
  })
})
