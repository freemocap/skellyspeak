// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useKeptHeight } from './useKeptHeight'

let grow: (height: number) => void
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(seen: (entries: { contentRect: { height: number } }[]) => void) { grow = height => act(() => seen([{ contentRect: { height } }])) }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

function Answer({ there }: { there: boolean }) {
  const { answer, kept } = useKeptHeight(there)
  return there ? <div ref={answer}>Lines</div> : <p style={{ minBlockSize: kept }}>Waiting</p>
}
const waiting = (view: ReturnType<typeof render>) => view.getByText('Waiting').style.minBlockSize

it('keeps the height of an answer for what stands in its place until the next one has come', () => {
  const view = render(<Answer there={false} />)
  // Nobody knows yet how high one is.
  expect(waiting(view)).toBe('')
  view.rerender(<Answer there />)
  grow(180.4); grow(212.6)
  view.rerender(<Answer there={false} />)
  expect(waiting(view)).toBe('213px')
  // While it is taken off the page it has no height, which is nothing to remember.
  view.rerender(<Answer there />)
  grow(0)
  view.rerender(<Answer there={false} />)
  expect(waiting(view)).toBe('213px')
})
