// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { afterLast, lastWhole, rowsOf, useNarrow, useWholeRows } from './useWholeRows'

const box = (top: number, height: number) => ({ top, bottom: top + height })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('finds the rows of a list, with whatever stands lower in the middle of one', () => {
  expect(rowsOf([])).toEqual([])
  // A blank paper is lower than the words beside it, and begins no row of its own.
  expect(rowsOf([box(0, 54), box(0, 54), box(10, 34), box(62, 54), box(124, 54)])).toEqual([box(0, 54), box(62, 54), box(124, 54)])
  // It counts from the highest of them, wherever that one stands.
  expect(rowsOf([box(10, 34), box(0, 54), box(72, 34), box(62, 54)])).toEqual([box(0, 54), box(62, 54)])
})

it('ends a list after the last row that has room, and never before the first', () => {
  const rows = [box(0, 54), box(62, 54), box(124, 54)]
  expect([200, 178, 177, 116, 100, 20].map(most => lastWhole(rows, most))).toEqual([178, 178, 116, 116, 54, 54])
  expect(lastWhole([], 100)).toBe(0)
})

it('leaves as much room at the end as a row needs to stand at the top', () => {
  const rows = [box(6, 40), box(52, 40), box(98, 40), box(144, 40)]
  // 190 pixels of rows in 100: at the end the third of them is at the top, as far from the edge as the first is at the beginning.
  expect(afterLast(rows, 190, 100)).toBe(2)
  expect(92 + 100).toBe(190 + 2)
  // All of it is in sight, and what is left under the last of them is nothing to scroll to.
  expect(afterLast(rows, 190, 190)).toBe(0)
  expect(afterLast(rows, 194, 186)).toBe(0)
  expect(afterLast(rows, 194, 183)).toBeGreaterThan(0)
  expect(afterLast([], 0, 100)).toBe(0)
})

/** Two groups of three rows, each 40 pixels high, in a list that may be `most` pixels high. */
function List({ most }: { most: number }) {
  const list = useRef<HTMLDivElement>(null)
  useWholeRows(list, 'span', { groups: 'p' })
  return <div ref={list} data-testid="list" style={{ maxHeight: most, padding: 0, borderWidth: 0 }}>{[0, 3].map(first => <p key={first}>{[0, 1, 2].map(nth => <span key={nth}>{first + nth}</span>)}</p>)}</div>
}
const inSight = () => screen.getAllByText(/\d/).filter(node => !node.hasAttribute('data-cut')).map(node => Number(node.textContent))
function measured(high: () => number) {
  const list = (node: HTMLElement) => node.dataset.testid === 'list'
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) { return this.closest('[data-testid]') })
  // A row holds one number, and a group those of all its rows.
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return 40 * Number(this.textContent![0]) })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return 40 * this.textContent!.length })
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) { return list(this as HTMLElement) ? parseFloat((this as HTMLElement).style.height) || high() : 40 })
}

it('is as high as the rows that fit, and leaves out what would be cut through', () => {
  measured(() => 150)
  render(<List most={150} />)
  const list = screen.getByTestId('list')
  // Three rows of 40 pixels fit into 150 with what stands out around them, and the fourth would be cut.
  expect(list.style.height).toBe('123px')
  expect(inSight()).toEqual([0, 1, 2])
  expect(list).toHaveAttribute('data-more')
  // The second group has nothing to show, so it is not there either.
  expect([...list.querySelectorAll('p')].map(group => group.hasAttribute('data-cut'))).toEqual([false, true])
  act(() => { list.scrollTop = 60; list.dispatchEvent(new Event('scroll')) })
  expect(inSight()).toEqual([2, 3])
  // The last three at the end, and no farther.
  expect(list.style.paddingBottom).toBe('3px')
  act(() => { list.scrollTop = 120; list.dispatchEvent(new Event('scroll')) })
  expect(inSight()).toEqual([3, 4, 5])
  expect(list).not.toHaveAttribute('data-more')
})

it('shows as much as there is room for of a row that is higher than all of the list', () => {
  // Whatever holds the list leaves it less than one row.
  measured(() => 30)
  render(<List most={400} />)
  expect(inSight()).toContain(0)
  expect(screen.getByTestId('list')).toHaveAttribute('data-more')
})

it('keeps the height that it has found, however much room is kept under the last row', () => {
  let tell = () => {}
  vi.stubGlobal('ResizeObserver', class { constructor(seen: () => void) { tell = seen } observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => { draw(); return 0 })
  measured(() => 236)
  // A finger may reach out of the last row, unless there is as much room as that anyway.
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) { return 240 + Math.max(8, parseFloat((this as HTMLElement).style.paddingBottom) || 0) })
  render(<List most={236} />)
  const { style } = screen.getByTestId('list'), found = style.cssText
  expect(style.height).toBe('203px')
  for (let again = 0; again < 3; again++) { act(() => tell()); expect(style.cssText).toBe(found) }
})

it('shows everything where there is room for it', () => {
  measured(() => 240)
  render(<List most={400} />)
  expect(screen.getByTestId('list').style.height).toBe('')
  expect(inSight()).toEqual([0, 1, 2, 3, 4, 5])
  expect(screen.getByTestId('list')).not.toHaveAttribute('data-more')
})

it('says when there is little room, also after it has changed', () => {
  let wide = 400, tell = () => {}
  vi.stubGlobal('ResizeObserver', class { constructor(seen: () => void) { tell = seen } observe() {} disconnect() {} })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => wide)
  function Place() { const place = useRef<HTMLDivElement>(null); return <div ref={place}>{useNarrow(place, 540) ? 'narrow' : 'wide'}</div> }
  render(<Place />)
  expect(screen.getByText('narrow')).toBeInTheDocument()
  wide = 600; act(() => tell())
  expect(screen.getByText('wide')).toBeInTheDocument()
  // Behind another page nothing has a size.
  wide = 0; act(() => tell())
  expect(screen.getByText('wide')).toBeInTheDocument()
})
