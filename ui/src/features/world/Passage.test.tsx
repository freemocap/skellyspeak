// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Passage, type Heading, type PassageHandle } from './Passage'

const HOME: Heading = { name: 'Oaxaca Valley', language: { text: 'Spanish', tag: 'en' } }
const AWAY: Heading = { name: 'Cedar Lanes', language: { text: 'Japanese', tag: 'en' } }

/** jsdom animates nothing: these say what was set going, and finish when told to. */
interface Moving { on: Element; from: Keyframe; to: Keyframe; finish: () => void; stop: () => void; cancelled: boolean }
let moving: Moving[]
beforeEach(() => {
  moving = []
  Element.prototype.animate = function (this: Element, frames: Keyframe[]) {
    const one: Moving = { on: this, from: frames[0], to: frames[1], finish: () => {}, stop: () => {}, cancelled: false }
    moving.push(one)
    return { finished: new Promise<void>((done, stop) => { one.finish = done; one.stop = () => stop(new Error('cancelled')) }), cancel: () => { one.cancelled = true; one.stop() } } as unknown as Animation
  }
})
afterEach(() => { Reflect.deleteProperty(Element.prototype, 'animate'); delete document.documentElement.dataset.motion })

function open(first: Heading | null = HOME) {
  const ref = createRef<PassageHandle>()
  render(<div><section className="world-scene" /><Passage ref={ref} first={first} /></div>)
  return { passage: ref.current!, root: document.querySelector<HTMLElement>('.passage')!, scene: document.querySelector<HTMLElement>('.world-scene')! }
}
const settle = async () => { await act(async () => { moving.forEach(one => one.finish()); moving = [] }) }
const scaleOf = (scene: Element) => { const one = moving.find(({ on }) => on === scene)!; return [Number(one.from.scale), Number(one.to.scale)] }

it('starts in the dark over the first scene, so nothing half drawn shows', () => {
  const { root } = open()
  expect(root.dataset.state).toBe('closed')
  expect(screen.getByRole('status')).toHaveTextContent('Oaxaca ValleySpanish')
})

it('comes closer all the way in, and stays dark while the next scene is drawn', async () => {
  const { passage, root, scene } = open()
  let covered = false
  await act(async () => { void passage.cover(AWAY).then(() => { covered = true }) })
  expect(root.dataset.state).toBe('closing')
  expect(covered).toBe(false)
  expect(screen.getByRole('status')).toHaveTextContent('Cedar LanesJapanese')
  const [from, to] = scaleOf(scene)
  expect(from).toBe(1)
  expect(to).toBeGreaterThan(1)
  const before = [...moving]
  await settle()
  expect(covered).toBe(true)
  expect(root.dataset.state).toBe('closed')
  expect(before.every(one => one.cancelled)).toBe(true)
  // The next one goes on growing.
  await act(async () => { void passage.clear() })
  expect(root.dataset.state).toBe('opening')
  const [small, whole] = scaleOf(scene)
  expect(small).toBeLessThan(1)
  expect(whole).toBe(1)
  await settle()
  expect(root.dataset.state).toBe('open')
})

it('gets farther away all the way out', async () => {
  const { passage, scene } = open()
  await act(async () => { void passage.cover({ ...AWAY, farther: true }) })
  expect(scaleOf(scene)[1]).toBeLessThan(1)
  await settle()
  await act(async () => { void passage.clear() })
  expect(scaleOf(scene)[0]).toBeGreaterThan(1)
  await settle()
  // The way back in is one closer again.
  await act(async () => { void passage.cover(HOME) })
  expect(scaleOf(scene)[1]).toBeGreaterThan(1)
})

it('turns around for whoever is quicker than it, and never shows what is not drawn yet', async () => {
  const { passage, root } = open()
  await act(async () => { void passage.clear() })
  const slow = [...moving]
  moving = []
  let covered = false
  await act(async () => { void passage.cover(AWAY).then(() => { covered = true }) })
  expect(slow.every(one => one.cancelled)).toBe(true)
  expect([root.dataset.state, covered]).toEqual(['closing', false])
  await settle()
  expect([root.dataset.state, covered]).toEqual(['closed', true])
})

it('only fades when motion is reduced', async () => {
  document.documentElement.dataset.motion = 'reduced'
  const { passage, root } = open()
  await act(async () => { void passage.clear() })
  expect(moving.map(({ on, from, to }) => [on, from, to])).toEqual([[root, { opacity: 1 }, { opacity: 0 }]])
  await settle()
  expect(root.dataset.state).toBe('open')
})
