// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { recordCanvases } from '../../../tests/fixtures/canvas'
import { Curtain, type CurtainHandle } from './Curtain'

let canvases: ReturnType<typeof recordCanvases>
let finish: () => void
beforeEach(() => {
  canvases = recordCanvases()
  Element.prototype.animate = vi.fn(() => ({ finished: new Promise<void>(done => { finish = done }), cancel: vi.fn() }) as unknown as Animation)
})
afterEach(() => { Reflect.deleteProperty(Element.prototype, 'animate'); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function open() {
  const ref = createRef<CurtainHandle>(), { container } = render(<Curtain ref={ref} />)
  return { curtain: ref.current!, canvas: container.querySelector('canvas')! }
}
const picture = Object.assign(document.createElement('canvas'), { width: 300, height: 200 })

it('shows the last picture of a scene until the next one is there', async () => {
  const { curtain, canvas } = open()
  expect(canvas.hidden).toBe(true)
  curtain.hold(picture)
  expect(canvas.hidden).toBe(false)
  expect([canvas.width, canvas.height]).toEqual([300, 200])
  expect(canvases.on(canvas)).toMatchObject([{ kind: 'image', art: picture, x: 0, y: 0, width: 300, height: 200 }])
  let cleared = false
  await act(async () => { void curtain.clear().then(() => { cleared = true }) })
  expect(cleared).toBe(false)
  await act(async () => finish())
  expect(cleared).toBe(true)
  expect(canvas.hidden).toBe(true)
  // A picture as large as the screen is not kept for nothing.
  expect(canvas.width).toBe(0)
})

it('has nothing to clear when nothing was held', async () => {
  const { curtain, canvas } = open()
  curtain.hold(Object.assign(document.createElement('canvas'), { width: 0, height: 0 }))
  await curtain.clear()
  expect(canvas.hidden).toBe(true)
  expect(Element.prototype.animate).not.toHaveBeenCalled()
})

it('goes away as well where nothing can be animated', async () => {
  Reflect.deleteProperty(Element.prototype, 'animate')
  const { curtain, canvas } = open()
  curtain.hold(picture)
  await curtain.clear()
  expect(canvas.hidden).toBe(true)
})
