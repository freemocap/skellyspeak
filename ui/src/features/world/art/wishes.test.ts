import { describe, expect, it } from 'vitest'
import { layouts, planAt } from '../../../../tests/fixtures/town'
import { stories, worldCatalog } from '../../../../tests/fixtures/world'
import { layTown } from '../../../domain/world/town'
import { drained } from '../../../domain/world/work'
import type { Sprite } from './pixels'
import { dressingStage, type StageItem } from './stage'

const { look } = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!
const [, layout] = layouts[0]
/** What stands in a village where everything is open and these things were decided. */
const stage = (wishes: Record<string, string>, closed?: string): StageItem[] => {
  const map = layTown(planAt(layout, 41, 2))
  for (const plot of map.plots) if (plot.archetypeId === closed) plot.thorns = { gone: 1, all: 6 }
  return drained(dressingStage(map, look, 41, false, wishes))
}
const print = ({ width, data }: Sprite) => `${width}:${data.reduce((sum, tone, index) => (sum * 31 + tone + index) >>> 0, 7)}`
const pictures = (items: StageItem[]) => items.map(item => `${item.key} ${item.x} ${item.y} ${item.frames.map(print).join()}`).sort().join('\n')

describe('what the learner decided', () => {
  const plain = pictures(stage({}))

  it.each(stories.wishes.map(wish => [wish.id, wish] as const))('shows in the village for every answer: %s', (id, { options }) => {
    const shown = options.map(option => pictures(stage({ [id]: option })))
    for (const [index, picture] of shown.entries()) expect(picture, options[index]).not.toBe(plain)
    expect(new Set(shown).size).toBe(options.length)
  })

  it('changes nothing for a word that nobody has drawn', () => {
    expect(pictures(stage({ awning: 'plaid', cat: 'invisible', square: 'silence', sign: 'gravel', vane: 'arrow', bed: 'rocks' }))).toBe(plain)
  })

  it('is not there while thorns have the place', () => {
    for (const [id, option, place] of [['cat', 'orange', 'home'], ['sign', 'coffee', 'cafe'], ['vane', 'fish', 'workshop'], ['square', 'music', 'plaza'], ['awning', 'blue', 'shop']]) expect(pictures(stage({ [id]: option }, place)), id).toBe(pictures(stage({}, place)))
  })

  it('stands among everything else in the order of drawing', () => {
    const items = stage({ square: 'lights', cat: 'black', sign: 'chocolate', vane: 'star' })
    expect([...items].sort((a, b) => a.depth - b.depth || a.y - b.y || a.x - b.x).map(item => item.key)).toEqual(items.map(item => item.key))
    expect(new Set(items.map(item => item.key)).size).toBe(items.length)
    // The lamps between two posts light the square after dark.
    expect(items.filter(item => item.key.startsWith('wish-glow')).every(item => item.light > 0)).toBe(true)
  })
})
