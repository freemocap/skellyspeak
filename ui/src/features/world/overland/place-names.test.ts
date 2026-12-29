// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { writePlaceNames, type PlaceName } from './place-names'
import { OverlandWorld, type OverlandSpot } from './state'

const world = new OverlandWorld(['oaxaca', 'puebla', 'lima'].map(id => ({ id, name: id, village: true, lat: 0, lon: 0, icon: null, known: '', who: '', gives: '', landing: false })))
const [oaxaca, puebla, lima] = world.spots
const named = (spot: OverlandSpot, x: number, y: number, more: Partial<PlaceName> = {}): PlaceName => ({ spot, text: spot.place.name, x, y, size: 3, kind: 'tangled', far: true, here: false, pointed: false, order: 10, ...more })

let host: HTMLElement
const onPress = vi.fn<(spot: OverlandSpot, event: MouseEvent) => void>()
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: (text: string) => ({ width: text.length * 8 }) } as unknown as null)
  host = document.createElement('div')
  Object.defineProperty(host, 'clientWidth', { value: 400 })
  document.body.append(host)
})
afterEach(() => { host.remove(); vi.restoreAllMocks(); onPress.mockReset() })
const shown = () => [...host.querySelectorAll('button')].filter(name => !name.hidden).map(name => name.textContent)

it('writes every name as a button that says which place it is', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 200, 100, { here: true, text: 'Enter oaxaca' }), named(lima, 200, 200)], [])
  const [here, other] = host.querySelectorAll('button')
  expect(here).toHaveTextContent('Enter oaxaca')
  expect(here).toHaveClass('is-here', 'world-button', 'primary')
  expect(other).toHaveClass('is-tangled', 'size-3', 'is-far')
  // Only the one where he is, or that is pointed at, is on the way of whoever uses the keys.
  expect([here.tabIndex, other.tabIndex]).toEqual([0, -1])
  expect(names.of(other)).toBe(lima)
  expect(names.of(host)).toBeNull()
  other.click()
  expect(onPress).toHaveBeenCalledExactlyOnceWith(lima, expect.any(MouseEvent))
  names.press(oaxaca)
  expect(onPress).toHaveBeenLastCalledWith(oaxaca, expect.any(MouseEvent))
})

it('leaves out a name that would lie on another one, but never the one where he is', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 200, 100, { order: 2 }), named(puebla, 210, 104, { order: 1 })], [])
  expect(shown()).toEqual(['puebla'])
  names.place([named(oaxaca, 200, 100, { order: -3, here: true }), named(puebla, 210, 104, { order: 1 })], [])
  expect(shown()).toEqual(['oaxaca'])
  // Nor what a panel covers.
  names.place([named(lima, 50, 50)], [{ x: 50, y: 50, w: 80, h: 80 }])
  expect(shown()).toEqual([])
  names.place([named(lima, 50, 50, { pointed: true })], [{ x: 50, y: 50, w: 80, h: 80 }])
  expect(shown()).toEqual(['lima'])
})

it('keeps the name of the place where he is on the screen', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 398, 100, { here: true })], [])
  expect(names.under(390, 110)).toBe(oaxaca)
  expect(names.under(340, 110)).toBe(oaxaca)
  names.place([named(oaxaca, 398, 100)], [])
  expect(names.under(340, 110)).toBeNull()
})

it('knows which name a finger means, also a little below it, and none above', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 200, 100), named(lima, 200, 130)], [])
  expect(names.under(200, 97)).toBeNull()
  expect(names.under(200, 105)).toBe(oaxaca)
  expect(names.under(200, 126)).toBe(oaxaca)
  expect(names.under(200, 134)).toBe(lima)
  expect(names.under(320, 105)).toBeNull()
  names.hide()
  expect(names.under(200, 105)).toBeNull()
  expect(shown()).toEqual([])
})

it('takes everything away with it', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 200, 100)], [])
  const [name] = host.querySelectorAll('button')
  names.clear()
  expect(host).toBeEmptyDOMElement()
  host.append(name)
  name.click()
  expect(onPress).not.toHaveBeenCalled()
})

it('writes names under one another that have to be there', () => {
  const names = writePlaceNames(host, onPress)
  names.place([named(oaxaca, 200, 100, { order: -3, here: true }), named(puebla, 230, 104, { order: -2, pointed: true }), named(lima, 300, 100, { order: -2, pointed: true })], [])
  // Each is right under its place, as long as no other one is there.
  expect([names.under(200, 101), names.under(300, 101)]).toEqual([oaxaca, lima])
  expect([names.under(230, 110), names.under(230, 124)]).toEqual([null, puebla])
})
