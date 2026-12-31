// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { recordCanvases } from '../../../../tests/fixtures/canvas'
import { layouts, planAt, walkableFrom } from '../../../../tests/fixtures/town'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { sequence } from '../../../domain/world/noise'
import { postFor } from '../../../domain/world/post'
import { layTown } from '../../../domain/world/town'
import { tileAt } from '../../../domain/world/walker'
import { gatherPassers } from './passers'

const looks = worldCatalog.regions.regions[0].residents.map(({ look }) => look)
const nowhere = () => false

beforeEach(() => { recordCanvases() })

describe.each(layouts)('strangers on the square of a village laid out as %s', (_, layout) => {
  it('stand about where one can walk, near its middle, and leave the place of whoever lives there', () => {
    for (let seed = 1; seed < 12; seed += 1) {
      const town = layTown(planAt(layout, seed * 3571, 2)), open = walkableFrom(town), random = sequence(seed), passers = gatherPassers(town, looks, random)
      const host = postFor(town, town.plots.find(({ archetypeId }) => archetypeId === 'plaza')!)
      expect(passers.figures().length).toBeGreaterThan(2)
      expect(passers.figures().map(tileAt)).not.toContainEqual(host)
      let walked = false
      for (let second = 0; second < 60; second += 0.25) { passers.step(0.25, random, false, nowhere); walked ||= passers.walk(() => true) }
      expect(walked).toBe(true)
      for (const figure of passers.figures()) {
        expect(open(tileAt(figure)), `seed ${seed}`).toBe(true)
        expect(Math.hypot(tileAt(figure).x - town.plaza.x, tileAt(figure).y - town.plaza.y)).toBeLessThan(12)
      }
    }
  })
})

it('stand still for whoever wants nothing to move, and are only seen where somebody looks', () => {
  const town = layTown(planAt(layouts[0][1], 5, 1)), random = sequence(4), passers = gatherPassers(town, looks, random), before = JSON.stringify(passers.figures().map(({ x, y }) => [x, y]))
  for (let second = 0; second < 30; second += 1) passers.step(1, random, true, nowhere)
  expect(JSON.stringify(passers.figures().map(({ x, y }) => [x, y]))).toBe(before)
  expect(passers.walk(() => true)).toBe(false)
  expect(new Set(passers.figures().map(({ sheet }) => sheet)).size).toBe(passers.figures().length)
})
