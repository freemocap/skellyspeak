import { expect, it } from 'vitest'
import { drawnOn, heldAt, standing } from './pace'

const side = { step: 2, goodTalks: 1, enough: 2, finding: false }
const pace = { languageId: 'spanish', varietyId: 'spanish-mexico', follows: true, chosen: null, understanding: side, speaking: { ...side, step: 1 } }

it('says how far somebody has got, and where a talk is held', () => {
  expect(standing('understanding', side, 2)).toEqual({ count: 5, step: 2, next: 2, laid: 1 / 2, enough: 2 })
  // One talk can be enough where there have been more already.
  expect(standing('understanding', { ...side, goodTalks: 2, enough: 1 }, 2).laid).toBe(1)
  expect(heldAt(pace, null)).toEqual({ understanding: 2, speaking: 1 })
  expect(heldAt(pace, { level: 'beginner', asks: 'word' })).toEqual({ understanding: 1, speaking: 0 })
})

it('shows the step of the talk that is going on, and of the next one beside it', () => {
  expect(drawnOn(pace, { level: 'beginner', asks: 'sentence' }).understanding).toMatchObject({ step: 1, next: 2, laid: 1 })
  expect(drawnOn(pace, { level: 'advanced', asks: 'sentence' }).understanding).toMatchObject({ step: 3, next: 2, laid: 0 })
})

it('goes nowhere from a level that somebody has chosen', () => {
  expect(drawnOn({ ...pace, follows: false, chosen: 'fluent' }, null)).toEqual({
    understanding: { count: 5, step: 4, next: 4, laid: 0, enough: 1 }, speaking: { count: 3, step: 2, next: 2, laid: 0, enough: 1 },
  })
})
