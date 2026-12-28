// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { Slider } from './Slider'

const onTurn = vi.fn(), onSettle = vi.fn()
function Volume() {
  const [value, setValue] = useState(80)
  return <Slider aria-label="Volume" min={0} max={100} value={value} onTurn={next => { onTurn(next); setValue(next) }} onSettle={onSettle} />
}
const slider = () => screen.getByRole('slider')
/** What a browser does with a finger: it sets the slider at once, and follows it along. */
const touch = (value: number) => { fireEvent.pointerDown(slider(), { pointerType: 'touch', clientX: 20, clientY: 20 }); fireEvent.change(slider(), { target: { value } }) }
const move = (clientX: number, clientY: number) => fireEvent.pointerMove(slider(), { pointerType: 'touch', clientX, clientY })

beforeEach(() => { onTurn.mockReset(); onSettle.mockReset(); render(<Volume />) })

it('is left alone by a finger that scrolls past it', () => {
  touch(20)
  move(21, 24)
  move(22, 60)
  fireEvent.pointerUp(slider(), { pointerType: 'touch' })
  // Where the page moves, the browser takes the finger away.
  touch(35)
  fireEvent.pointerCancel(slider(), { pointerType: 'touch' })
  expect(slider()).toHaveValue('80')
  expect(onTurn).not.toHaveBeenCalled()
  expect(onSettle).not.toHaveBeenCalled()
})

it('follows a finger that goes along it, and goes where one taps', () => {
  touch(20)
  move(29, 21)
  fireEvent.change(slider(), { target: { value: 28 } })
  fireEvent.change(slider(), { target: { value: 45 } })
  expect(slider()).toHaveValue('45')
  expect(onSettle).not.toHaveBeenCalled()
  fireEvent.pointerUp(slider(), { pointerType: 'touch' })
  touch(60)
  expect(slider()).toHaveValue('45')
  fireEvent.pointerUp(slider(), { pointerType: 'touch' })
  expect(slider()).toHaveValue('60')
  expect(onTurn.mock.calls.flat()).toEqual([28, 45, 60])
  expect(onSettle.mock.calls.flat()).toEqual([45, 60])
})

it('follows a mouse and the keys at once', () => {
  fireEvent.pointerDown(slider(), { pointerType: 'mouse', clientX: 20, clientY: 20 })
  fireEvent.change(slider(), { target: { value: 10 } })
  expect(slider()).toHaveValue('10')
  fireEvent.pointerUp(slider(), { pointerType: 'mouse' })
  fireEvent.change(slider(), { target: { value: 11 } })
  fireEvent.keyUp(slider(), { key: 'ArrowRight' })
  fireEvent.blur(slider())
  expect(onSettle.mock.calls.flat()).toEqual([10, 11])
})
