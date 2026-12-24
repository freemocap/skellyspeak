// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Passage, type Heading, type PassageHandle } from './Passage'

const HOME: Heading = { name: 'Oaxaca Valley', language: { text: 'Spanish', tag: 'en' }, night: false }
const AWAY: Heading = { name: 'Cedar Lanes', language: { text: 'Japanese', tag: 'en' }, night: true }

/** jsdom animates nothing: these say what was set going, and finish when told to. */
interface Moving { on: Element; from: Keyframe; to: Keyframe; delay: number; finish: () => void; cancelled: boolean }
let moving: Moving[]
beforeEach(() => {
  moving = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const one: Moving = { on: this, from: frames[0], to: frames[1], delay: Number(options.delay ?? 0), finish: () => {}, cancelled: false }
    moving.push(one)
    return { finished: new Promise<void>(done => { one.finish = done }), cancel: () => { one.cancelled = true } } as unknown as Animation
  }
})
afterEach(() => { vi.restoreAllMocks(); Reflect.deleteProperty(Element.prototype, 'animate'); delete document.documentElement.dataset.motion })

function open(first: Heading | null = HOME) {
  const ref = createRef<PassageHandle>()
  render(<Passage ref={ref} first={first} />)
  return { passage: ref.current!, root: document.querySelector<HTMLElement>('.passage')! }
}
const settle = async () => { await act(async () => { moving.forEach(one => one.finish()) }) }
const bank = (one: Moving) => [...one.on.classList].filter(name => name !== 'cloud-bank').join(' ')

it('starts closed over the first scene, so nothing half drawn shows', () => {
  const { root } = open()
  expect(root.dataset.state).toBe('closed')
  expect(screen.getByRole('status')).toHaveTextContent('Oaxaca ValleySpanish')
})

it('closes from both sides, the far bank first, and stays closed while the next scene is drawn', async () => {
  const { passage, root } = open()
  let covered = false
  await act(async () => { void passage.cover(AWAY).then(() => { covered = true }) })
  expect(root.dataset.state).toBe('closing')
  expect(moving.map(bank)).toEqual(['far left', 'far right', 'near left', 'near right'])
  expect(moving.map(one => one.delay)).toEqual([...moving.map(one => one.delay)].sort((a, b) => a - b))
  for (const { from, to } of moving) { expect(from.transform).toMatch(/translateX\(-?104%\)/); expect(to.transform).toBe('none') }
  expect(covered).toBe(false)
  // The clouds take the light of where the learner is headed.
  expect(screen.getByRole('status')).toHaveTextContent('Cedar LanesJapanese')
  expect(root.dataset.night).toBe('')
  await settle()
  expect(covered).toBe(true)
  expect(root.dataset.state).toBe('closed')
  expect(moving.every(one => one.cancelled)).toBe(true)
})

it('parts again to the side each bank came from, the near bank first', async () => {
  const { passage, root } = open()
  await act(async () => { void passage.clear() })
  expect(root.dataset.state).toBe('opening')
  for (const one of moving) expect(one.to.transform).toBe(bank(one).endsWith('left') ? 'translateX(-104%)' : 'translateX(104%)')
  const waits = Object.fromEntries(moving.map(one => [bank(one), one.delay]))
  expect(Math.max(waits['near left'], waits['near right'])).toBeLessThan(Math.min(waits['far left'], waits['far right']))
  await settle()
  expect(root.dataset.state).toBe('open')
})

it('only fades when motion is reduced', async () => {
  document.documentElement.dataset.motion = 'reduced'
  const { passage, root } = open()
  await act(async () => { void passage.clear() })
  expect(moving.map(({ on, from, to }) => [on, from, to])).toEqual([[root, { opacity: 1 }, { opacity: 0 }]])
  await settle()
  expect(root.dataset.state).toBe('open')
})
