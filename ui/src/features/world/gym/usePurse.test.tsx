// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { usePurse } from './GymFrame'

/** What happens when the coins that are on their way have landed. */
const landings = vi.hoisted(() => [] as (() => void)[])
vi.mock('./flying-coins', () => ({ flyCoins: (_: unknown, __: unknown, ___: unknown, ____: number, landed: () => void) => { landings.push(landed) } }))
vi.mock('../../../platform/audio/reward-sounds', () => ({ playRewardSound: () => {} }))
vi.mock('../../../platform/appearance/motion', () => ({ useReducedMotion: () => false }))
afterEach(() => { cleanup(); landings.length = 0 })

it('counts coins that land once, whether the round has paid by then or not', () => {
  let pay = (_: number) => {}
  function Room({ over }: { over: boolean }) {
    const host = useRef<HTMLDivElement>(null), purse = usePurse(host, () => ({ x: 0, y: 0 }), over)
    pay = purse.pay
    return <div ref={host}><span ref={purse.purse}>{purse.flown}</span></div>
  }
  const { container, rerender } = render(<Room over={false} />)
  act(() => { pay(2); pay(1) })
  act(() => { landings[0]() })
  expect(container).toHaveTextContent('2')
  // The round has paid, and what is in the book has all three of them.
  rerender(<Room over />)
  expect(container).toHaveTextContent('0')
  act(() => { landings[1]() })
  expect(container).toHaveTextContent('0')
})
