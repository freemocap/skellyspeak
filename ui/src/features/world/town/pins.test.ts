// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { createPins } from './pins'

const div = () => document.createElement('div')
/** 400 world pixels wide: 800 on screen, at two to one. */
const VIEW = { left: 100, right: 500 }
const leanOf = (element: HTMLElement) => element.style.getPropertyValue('--label-lean')

test('everything moves with the camera, on one layer', () => {
  const layer = div(), name = div()
  const pins = createPins(layer)
  pins.scale(2)
  pins.set('villager:laila', name, () => ({ x: 300, y: 80 }))
  pins.place({ x: 100, y: 40 }, VIEW)
  expect(layer.style.transform).toBe('translate3d(-200px, -80px, 0px)')
  expect(name.style.transform).toBe('translate3d(600px, 160px, 0px)')
})

test('what has a size in the village covers it, and grows as the view comes closer', () => {
  const sign = div()
  const pins = createPins(div())
  pins.scale(2)
  pins.set('building:shop', sign, () => ({ x: 300, y: 80, box: { left: -20, top: -50, width: 40, height: 50 } }))
  pins.place({ x: 0, y: 0 }, VIEW)
  expect(sign.style.transform).toBe('translate3d(560px, 60px, 0px)')
  expect([sign.style.width, sign.style.height]).toEqual(['80px', '100px'])
  pins.scale(3)
  pins.place({ x: 0, y: 0 }, VIEW)
  expect([sign.style.width, sign.style.height]).toEqual(['120px', '150px'])
})

test('words stand over whoever says them, and shift where the view or a window ends', () => {
  const person = div()
  const pins = createPins(div())
  pins.scale(2)
  pins.set('villager:laila', person, () => ({ x: 300, y: 80 }))
  pins.place({ x: 100, y: 0 }, VIEW)
  expect(leanOf(person)).toBe('-50%')
  // A window opens over the right of the view, 60 pixels from them.
  pins.place({ x: 100, y: 0 }, { left: 100, right: 330 })
  expect(leanOf(person)).toBe('clamp(-392px, -50%, calc(52px - 100%))')
  // Out of sight, nobody has to be read.
  pins.place({ x: 100, y: 0 }, { left: 600, right: 1000 })
  expect(leanOf(person)).toBe('-50%')
})

test('the learner speaks to one side, and turns to the other where that has more room', () => {
  const learner = div()
  let leans: 'left' | 'right' = 'left'
  const pins = createPins(div())
  pins.scale(2)
  pins.set('hero', learner, () => ({ x: 300, y: 80, leans }))
  pins.place({ x: 100, y: 0 }, VIEW)
  expect(leanOf(learner)).toBe('calc(12px - 100%)')
  leans = 'right'
  pins.place({ x: 100, y: 0 }, VIEW)
  expect(leanOf(learner)).toBe('-12px')
})

test('a label is never wider than what can be seen of the village', () => {
  const layer = div()
  const pins = createPins(layer)
  pins.scale(2)
  pins.place({ x: 100, y: 0 }, { left: 100, right: 180 })
  expect(layer.style.getPropertyValue('--label-room')).toBe('144px')
})

test('somebody who has left the village, or an element that is gone, is left alone', () => {
  const person = div()
  const pins = createPins(div())
  let here = true
  pins.set('villager:laila', person, () => here ? { x: 10, y: 10 } : null)
  pins.place({ x: 0, y: 0 }, VIEW)
  here = false
  pins.place({ x: 50, y: 0 }, VIEW)
  expect(person.style.transform).toBe('translate3d(10px, 10px, 0px)')
  here = true
  pins.set('villager:laila', null, () => null)
  person.style.transform = ''
  pins.place({ x: 0, y: 0 }, VIEW)
  expect(person.style.transform).toBe('')
})
