import { expect, it } from 'vitest'
import type { Standing } from './counter'
import { kept, whose } from './tray'

const guest = (nth: number, wants: Record<string, number>, mood: Standing['mood'] = 'waiting') => ({ guest: { nth, wants: Object.entries(wants).map(([good, count]) => ({ good, count })) }, mood }) as Standing

it('leaves on a tray whatever was ordered, and no more of it than that', () => {
  const wants = [{ good: 'tea', count: 2 }, { good: 'cake', count: 1 }]
  expect(kept(['tea', 'coffee', 'tea', 'tea'], wants)).toEqual(['tea', 'tea'])
  expect(kept(['coffee'], wants)).toEqual([])
})

it('goes to whoever has ordered just that, and otherwise to whoever has waited longest', () => {
  const all = [guest(4, { tea: 1 }), guest(2, { water: 1 }), guest(3, { tea: 1, cake: 1 })]
  expect(whose(['tea'], all)).toBe(4)
  expect(whose(['cake', 'tea'], all)).toBe(3)
  expect(whose(['coffee'], all)).toBe(2)
  // Nobody is served twice.
  expect(whose(['tea'], [guest(1, { tea: 1 }, 'glad'), guest(5, { water: 1 })])).toBe(5)
  expect(whose(['tea'], [])).toBeUndefined()
})
