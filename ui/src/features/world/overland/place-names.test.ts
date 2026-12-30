// @vitest-environment jsdom
import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writePlaceNames, type PlaceName } from './place-names'
import { OverlandWorld, type OverlandSpot } from './state'

const world = new OverlandWorld(['oaxaca', 'puebla', 'lima'].map(id => ({ id, name: id, village: true, lat: 0, lon: 0, icon: null, known: '', who: '', gives: '', landing: false })))
const [oaxaca, puebla, lima] = world.spots
const GYM = { glyph: 'barbell', word: 'Gym' } as const, CAFE = { glyph: 'cup', word: 'Café' } as const
const named = (spot: OverlandSpot, x: number, y: number, more: Partial<PlaceName> = {}): PlaceName => ({ spot, text: spot.place.name, x, y, size: 3, kind: 'tangled', far: true, here: false, pointed: false, order: 10, signs: [], bare: false, ...more })

let host: HTMLElement
const onPress = vi.fn<(spot: OverlandSpot, event: MouseEvent) => void>()
beforeEach(() => {
  vi.stubGlobal('ImageData', class {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: (text: string) => ({ width: text.length * 8 }), putImageData() {}, drawImage() {} } as unknown as null)
  host = document.createElement('div')
  Object.defineProperty(host, 'clientWidth', { value: 400 })
  document.body.append(host)
})
afterEach(() => { host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); onPress.mockReset() })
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

it('keeps what has to be read clear of the keys at the side of the map', () => {
  const names = writePlaceNames(host, onPress), keys = { x: 380, y: 100, w: 40, h: 200 }
  names.place([named(oaxaca, 350, 100, { pointed: true })], [keys])
  // It ends where the keys begin, at 360.
  expect([names.under(320, 105), names.under(361, 105)]).toEqual([oaxaca, null])
  names.place([named(oaxaca, 350, 300, { pointed: true })], [keys])
  expect(names.under(361, 305)).toBe(oaxaca)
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

describe('signs for what there is to play', () => {
  const all = () => [...host.querySelectorAll('button')].filter(name => !name.hidden)
  const signsIn = (name: Element) => name.querySelectorAll('.pixel-art').length

  it('stand there without a name where nobody wants names, and still say which place it is', () => {
    const names = writePlaceNames(host, onPress)
    names.place([named(oaxaca, 200, 100, { bare: true, signs: [CAFE, GYM] }), named(lima, 200, 200, { bare: true, signs: [GYM], far: false })], [])
    const [far, near] = all()
    expect([signsIn(far), signsIn(near)]).toEqual([2, 1])
    expect(screen.getByRole('button', { name: 'oaxaca, Café, Gym' })).toBe(far)
    expect(far.firstChild).not.toBeInstanceOf(Text)
    expect(far).toHaveClass('is-bare', 'is-far')
    expect(near).not.toHaveClass('is-far')
    near.click()
    expect(onPress).toHaveBeenCalledExactlyOnceWith(lima, expect.any(MouseEvent))
  })

  it('come after the name, which is there for whoever points at them', () => {
    const names = writePlaceNames(host, onPress), at = (more: Partial<PlaceName>) => { names.place([named(oaxaca, 200, 100, { bare: true, signs: [GYM], ...more })], []); return all()[0] }
    expect(at({ bare: false }).firstChild).toHaveTextContent('oaxaca')
    expect(at({}).firstChild).not.toBeInstanceOf(Text)
    expect(at({ pointed: true }).firstChild).toHaveTextContent('oaxaca')
    expect(at({ here: true, text: 'Enter oaxaca' })).toHaveAccessibleName('Enter oaxaca, Gym')
    // A place that has nothing any more is only a name again.
    const plain = at({ bare: false, signs: [] })
    expect([plain, signsIn(plain)]).toEqual([all()[0], 0])
    expect(plain).toHaveAccessibleName('oaxaca')
  })

  it('never lie on each other or on him, and no name takes their room', () => {
    const names = writePlaceNames(host, onPress), side = (more: Partial<PlaceName> = {}) => [named(oaxaca, 180, 100, { order: 1, signs: [GYM], ...more }), named(puebla, 220, 100, { order: 2, signs: [CAFE], ...more })]
    // There is room for the signs of both, and for the name of neither.
    names.place(side(), [])
    expect(all().map(name => [signsIn(name), name.classList.contains('is-bare')])).toEqual([[1, true], [1, true]])
    names.place([named(oaxaca, 200, 100, { order: 1, bare: true, signs: [GYM] }), named(puebla, 205, 100, { order: 2, bare: true, signs: [CAFE] })], [])
    expect(all().map(name => name.getAttribute('aria-label'))).toEqual(['oaxaca, Gym'])
    // He walks over them, and names stay where they are.
    const him = { x: 200, y: 100, w: 20, h: 30 }
    names.place([named(oaxaca, 200, 100, { bare: true, signs: [GYM] })], [], him)
    expect(all()).toEqual([])
    names.place([named(oaxaca, 200, 100, { signs: [GYM] })], [], him)
    expect(all().map(name => name.getAttribute('aria-label'))).toEqual(['oaxaca, Gym'])
  })
})
