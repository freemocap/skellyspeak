import { describe, expect, it } from 'vitest'
import { layouts, planAt, walkableFrom } from '../../../../tests/fixtures/town'
import { sequence } from '../../../domain/world/noise'
import { postFor } from '../../../domain/world/post'
import { canStand, layTown } from '../../../domain/world/town'
import { newWalker, standAt, tileAt } from '../../../domain/world/walker'
import { arrivingFolk, live, NOTICE, settledFolk } from './folk'

const map = layTown({
  setting: 'crossroads', seed: 11,
  slots: [
    { slotId: 'square', archetypeId: 'plaza', x: 0.5, y: 0.52, tier: 1 },
    { slotId: 'shop', archetypeId: 'shop', x: 0.25, y: 0.36, tier: 1 },
  ],
})
const faraway = { x: 8, y: 560 }

describe.each(layouts)('villagers of a village laid out as %s', (_, layout) => {
  const seeds = Array.from({ length: 24 }, (_, index) => index * 3571 + 5)

  it('spend the day where the learner can walk up to them, however far it has been built', () => {
    for (const seed of seeds) for (const tier of [1, 2, 3]) {
      const town = layTown(planAt(layout, seed, tier))
      const open = walkableFrom(town)
      for (const plot of town.plots) {
        const post = postFor(town, plot)
        expect(open(post), `${plot.slotId}, tier ${tier}, seed ${seed}`).toBe(true)
        expect(Math.hypot(post.x - plot.door.x, post.y - plot.door.y), `${plot.slotId}, tier ${tier}, seed ${seed}`).toBeLessThan(5)
      }
    }
  })

  it('never stand behind the house in front of them', () => {
    for (const seed of seeds) {
      const town = layTown(planAt(layout, seed, 3))
      for (const plot of town.plots) {
        const post = postFor(town, plot)
        const hiding = town.plots.filter(({ archetypeId, door }) => !['plaza', 'garden'].includes(archetypeId) && Math.abs(post.x - door.x) < 4 && door.y > post.y && door.y - post.y < 7)
        expect(hiding.map(house => house.slotId), `${plot.slotId}, seed ${seed}`).toEqual([])
      }
    }
  })
})

describe('villagers', () => {
  it('stand somewhere they can be reached, and stay near it all day', () => {
    const random = sequence(5)
    for (const plot of map.plots) {
      const post = postFor(map, plot)
      expect(canStand(map, post.x, post.y)).toBe(true)
      const folk = settledFolk('someone', post, random)
      let walked = 0
      for (let frame = 0; frame < 60 * 90; frame += 1) {
        const before = folk.walker.x
        live(map, folk, faraway, 1 / 60, random)
        walked += Math.abs(folk.walker.x - before)
        const at = tileAt(folk.walker)
        expect(canStand(map, at.x, at.y)).toBe(true)
        expect(Math.hypot(at.x - post.x, at.y - post.y)).toBeLessThan(9)
      }
      expect(walked).toBeGreaterThan(30)
    }
  })

  it('stop, turn to face a visitor and greet them once', () => {
    const random = sequence(9)
    const folk = settledFolk('someone', postFor(map, map.plots[1]), random)
    const visitor = { x: folk.walker.x - NOTICE + 10, y: folk.walker.y }
    const greetings = Array.from({ length: 120 }, () => live(map, folk, visitor, 1 / 60, random)).filter(Boolean)
    expect(greetings).toHaveLength(1)
    expect(folk.walker.heading).toBe('left')
    expect(folk.walker.walked).toBe(0)
  })

  it('walk up to the learner once the thorns let go of them, greet them, then go about their day', () => {
    const random = sequence(3)
    const learner = standAt(map.plaza)
    const folk = arrivingFolk(map, 'new', postFor(map, map.plots[1]), learner)
    expect(tileAt(folk.walker)).toEqual(folk.post)
    let greeted = false
    for (let frame = 0; frame < 60 * 30 && !greeted; frame += 1) greeted = live(map, folk, learner, 1 / 60, random)
    expect(greeted).toBe(true)
    expect(Math.hypot(folk.walker.x - learner.x, folk.walker.y - learner.y)).toBeLessThan(48)
    expect(folk.mood).toBe('about')
  })

  it('gather around the learner, each in a place of their own, when many are let go at once', () => {
    const here = { x: map.plaza.x, y: map.plaza.y + 3 }
    const learner = standAt(here)
    const come = [0, 1, 2].map(nth => arrivingFolk(map, `new-${nth}`, postFor(map, map.plots[nth % 2]), learner, nth))
    const ends = come.map(({ walker }) => walker.route.at(-1)!)
    expect(new Set(ends.map(({ x, y }) => `${x} ${y}`)).size).toBe(3)
    for (const end of ends) expect(Math.hypot(end.x - here.x, end.y - here.y)).toBeLessThan(3)
  })

  it('wait without greeting again once they have been spoken to', () => {
    const folk = { ...settledFolk('held', { ...map.plaza, y: map.plaza.y + 3 }, sequence(1)), mood: 'held' as const }
    const visitor = newWalker({ x: map.plaza.x + 3, y: map.plaza.y + 3 }, 80)
    expect(live(map, folk, visitor, 1, sequence(1))).toBe(false)
    expect(folk.walker.heading).toBe('right')
  })
})
