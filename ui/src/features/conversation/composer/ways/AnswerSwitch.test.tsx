// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { waysHere, type KeptWays, type Saying } from '../../../../domain/conversation/answer-ways'
import type { AnswerWay } from '../../../../generated/contracts'
import { AnswerSwitch } from './AnswerSwitch'

const COINS = { said: 5, typed: 4, built: 3, picked: 2, picked_after_a_miss: 1 }
function ways(kept: Partial<KeptWays> = {}, saying: Saying = 'heard', more: { disabled?: boolean; small?: boolean } = {}) {
  const onChoose = vi.fn<(way: AnswerWay) => void>()
  render(<AnswerSwitch here={waysHere({ used: [], hidden: [], ...kept }, saying)} saying={saying} onChoose={onChoose} pays={{ coins: COINS, draw: amount => <b>{amount} coins</b> }} {...more} />)
  return onChoose
}
const all = () => screen.queryAllByRole('radio')
const way = (name: string) => screen.getByRole('radio', { name })
afterEach(() => { vi.useRealTimers() })

it('shows all the ways side by side, with what each of them brings and the one in use lit', () => {
  const onChoose = ways({ used: ['built'] })
  expect(screen.getByRole('radiogroup', { name: 'How to answer' })).toBeInTheDocument()
  expect(all().map(one => one.textContent)).toEqual(['Say5 coins', 'Type4 coins', 'Build3 coins', 'Pick2 coins'])
  expect(all().map(one => one.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false'])
  expect(way('Build it')).toHaveAttribute('title', 'Build it: Choose words, turn them to the form you need, and put them in order')
  fireEvent.click(way('Pick it'))
  expect(onChoose).toHaveBeenCalledExactlyOnceWith('picked')
  fireEvent.click(way('Build it'))
  expect(onChoose).toHaveBeenCalledOnce()
})

it('leaves what they bring to the big button where there is little room', () => {
  ways({}, 'heard', { small: true })
  expect(all().map(one => one.textContent)).toEqual(['Say', 'Type', 'Build', 'Pick'])
})

it('goes along with the arrow keys, and past what is closed', () => {
  const onChoose = ways({ used: ['typed'] }, 'no-microphone')
  fireEvent.keyDown(way('Type it'), { key: 'ArrowRight' })
  expect(onChoose).toHaveBeenLastCalledWith('built')
  expect(way('Build it')).toHaveFocus()
  fireEvent.keyDown(way('Type it'), { key: 'ArrowLeft' })
  expect(onChoose).toHaveBeenLastCalledWith('picked')
})

it.each([['no-microphone', 'There is no microphone here'], ['not-heard', 'Nobody hears this language yet']] as const)('says why nothing can be said to whoever presses it: %s', (saying, why) => {
  vi.useFakeTimers()
  const onChoose = ways({}, saying)
  expect(way('Say it')).toHaveAttribute('aria-disabled', 'true')
  expect(way('Say it')).toHaveAttribute('title', why)
  fireEvent.click(way('Say it'))
  expect(screen.getByRole('status')).toHaveTextContent(why)
  expect(onChoose).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.queryByRole('status')).toBeNull()
})

it('warns where somebody is mostly misheard, and lets them speak', () => {
  const onChoose = ways({}, 'misheard')
  fireEvent.click(way('Say it'))
  expect(screen.getByRole('status')).toHaveTextContent('Often misheard in this language')
  expect(onChoose).toHaveBeenLastCalledWith('said')
})

it('waits while something is recorded', () => {
  ways({}, 'heard', { disabled: true })
  expect(all().every(one => (one as HTMLButtonElement).disabled)).toBe(true)
})

it('is only as much as is wanted, and nothing where there is only one way', () => {
  ways({ hidden: ['built', 'picked'] })
  expect(all()).toHaveLength(2)
  ways({ hidden: ['typed', 'built', 'picked'] })
  expect(all()).toHaveLength(2)
})
