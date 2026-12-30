// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { sceneAfterNight } from './mornings'

afterEach(() => localStorage.clear())

it('has another scene after every third night, also if the app was closed in between', () => {
  expect(Array.from({ length: 9 }, sceneAfterNight)).toEqual([null, null, 0, null, null, 1, null, null, 2])
  localStorage.setItem('skellyspeak_garden_nights', 'many')
  expect(sceneAfterNight()).toBeNull()
})
