// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TownEngine } from './engine'
import { Grounds } from './Grounds'

vi.mock('../../../platform/audio/reward-sounds', () => ({ unlockRewardAudio: vi.fn() }))

const engine = { drag: vi.fn(), pinch: vi.fn(), letGo: vi.fn(), fling: vi.fn(), zoom: vi.fn() }
const [pressed, left] = [vi.fn(), vi.fn()]
let canvas: HTMLCanvasElement
beforeEach(() => {
  for (const each of [...Object.values(engine), pressed, left]) each.mockReset()
  const place = createRef<HTMLCanvasElement>()
  render(<Grounds canvas={place} engine={engine as unknown as TownEngine} onPress={pressed} onZoomOut={left}><button type="button">Café</button></Grounds>)
  canvas = place.current!
})

/** One finger, or the mouse: down, along a line, and up again. */
const finger = (pointerId: number) => ({
  down: (clientX: number, clientY: number, on: Element = canvas) => { fireEvent.pointerDown(on, { pointerId, button: 0, clientX, clientY }) },
  move: (clientX: number, clientY: number) => { fireEvent.pointerMove(canvas, { pointerId, clientX, clientY }) },
  up: (clientX: number, clientY: number) => { fireEvent.pointerUp(canvas, { pointerId, clientX, clientY }) },
})
const added = (calls: unknown[][]) => calls.reduce<[number, number]>(([x, y], call) => [x + (call[0] as number), y + (call[1] as number)], [0, 0])

it('takes a press for a place to go to, and a slip of the finger as well', () => {
  const one = finger(1)
  one.down(100, 100); one.move(103, 102); one.up(103, 102)
  expect(pressed).toHaveBeenCalledExactlyOnceWith(103, 102)
  expect(engine.drag).not.toHaveBeenCalled()
})

it('moves the view with one finger, and pushes it on when that lets go in the middle of a move', () => {
  const one = finger(1)
  one.down(100, 100)
  for (let step = 1; step <= 8; step += 1) one.move(100 + step * 10, 100)
  one.up(180, 100)
  expect(added(engine.drag.mock.calls)).toEqual([80, 0])
  expect(pressed).not.toHaveBeenCalled()
  expect(engine.fling).toHaveBeenCalledOnce()
  expect(engine.fling.mock.calls[0][0]).toBeGreaterThan(100)
  expect(engine.fling.mock.calls[0][1]).toBe(0)
})

it('comes closer as two fingers go apart, about the place between them', () => {
  const [one, two] = [finger(1), finger(2)]
  one.down(100, 200); two.down(200, 200)
  for (let step = 1; step <= 5; step += 1) { one.move(100 - step * 10, 200); two.move(200 + step * 10, 200) }
  // Twice as far apart, however many moves that took.
  expect(engine.pinch.mock.calls.reduce((all, [by]) => all * (by as number), 1)).toBeCloseTo(2)
  expect(engine.pinch.mock.calls.at(-1)!.slice(1)).toEqual([150, 200])
  expect(engine.letGo).not.toHaveBeenCalled()
  one.up(50, 200)
  expect(engine.letGo).toHaveBeenCalledOnce()
  // The other one goes on moving the view, without a jump.
  engine.drag.mockClear()
  two.move(260, 210)
  expect(engine.drag).toHaveBeenCalledExactlyOnceWith(10, 10)
  two.up(260, 210)
  expect(pressed).not.toHaveBeenCalled()
})

it('moves the view with two fingers that stay equally far apart', () => {
  const [one, two] = [finger(1), finger(2)]
  one.down(100, 200); two.down(200, 200)
  for (let step = 1; step <= 5; step += 1) { one.move(100 + step * 8, 200 - step * 4); two.move(200 + step * 8, 200 - step * 4) }
  const [across, down] = added(engine.drag.mock.calls)
  expect(across).toBeCloseTo(40)
  expect(down).toBeCloseTo(-20)
  expect(engine.pinch.mock.calls.reduce((all, [by]) => all * (by as number), 1)).toBeCloseTo(1)
})

it('never opens a door that a finger only came down on for moving the view', () => {
  const door = canvas.nextElementSibling!, opened = vi.fn()
  door.addEventListener('click', opened)
  const one = finger(1)
  one.down(100, 100, door); one.move(160, 100); one.up(160, 100)
  fireEvent.click(door)
  expect(opened).not.toHaveBeenCalled()
  fireEvent.click(door)
  expect(opened).toHaveBeenCalledOnce()
})

describe('out of the village', () => {
  /** One turn of the wheel, so many milliseconds after the page was opened. */
  const wheel = (timeStamp: number, deltaY: number) => { const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }); Object.defineProperty(event, 'timeStamp', { value: timeStamp }); canvas.dispatchEvent(event) }

  it('goes the wheel once there is no farther view of it', () => {
    engine.zoom.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false)
    // One long stroke: it first brings all of the village into view.
    wheel(1000, 120); wheel(1200, 120)
    expect(left).not.toHaveBeenCalled()
    wheel(1400, 120)
    expect(left).not.toHaveBeenCalled()
    wheel(1600, 120)
    expect(left).toHaveBeenCalledOnce()
  })

  it('goes a new stroke at once where all of it was in view before', () => {
    engine.zoom.mockReturnValue(false)
    wheel(5000, 120)
    expect(left).toHaveBeenCalledOnce()
  })

  it('never goes the wheel that turns the other way', () => {
    engine.zoom.mockReturnValue(false)
    for (let nth = 0; nth < 5; nth += 1) wheel(1000 + nth * 400, -120)
    expect(left).not.toHaveBeenCalled()
  })

  it('go two fingers that close further than that, once, and what they do after that is not meant', () => {
    engine.pinch.mockReturnValueOnce(false).mockReturnValue(true)
    left.mockReturnValue(true)
    const [one, two] = [finger(1), finger(2)]
    one.down(100, 200); two.down(300, 200)
    one.move(140, 200)
    expect(left).not.toHaveBeenCalled()
    one.move(170, 200)
    expect(left).toHaveBeenCalledOnce()
    const moves = engine.pinch.mock.calls.length
    one.move(190, 200); two.move(230, 200)
    one.up(190, 200); two.up(230, 200)
    expect(engine.pinch.mock.calls.length).toBe(moves)
    expect(left).toHaveBeenCalledOnce()
    expect(engine.fling).not.toHaveBeenCalled()
    expect(pressed).not.toHaveBeenCalled()
    // The next touch is a new one.
    one.down(100, 100); one.up(100, 100)
    expect(pressed).toHaveBeenCalledOnce()
  })

  it('do they go on moving the view while they may not leave', () => {
    engine.pinch.mockReturnValue(true)
    left.mockReturnValue(false)
    const [one, two] = [finger(1), finger(2)]
    one.down(100, 200); two.down(300, 200)
    one.move(140, 200); one.move(170, 200)
    expect(engine.pinch).toHaveBeenCalledTimes(2)
  })
})
