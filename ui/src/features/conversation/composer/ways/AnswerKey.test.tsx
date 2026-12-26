// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { waysHere, type KeptWays, type Saying } from '../../../../domain/conversation/answer-ways'
import type { AnswerWay } from '../../../../generated/contracts'
import { AnswerKey } from './AnswerKey'

const COINS = { said: 5, typed: 4, built: 3, picked: 2, picked_after_a_miss: 1 }
function key(kept: Partial<KeptWays> = {}, saying: Saying = 'heard', disabled = false) {
  const onChoose = vi.fn<(way: AnswerWay) => void>()
  const view = render(<AnswerKey here={waysHere({ used: [], hidden: [], ...kept }, saying)} saying={saying} disabled={disabled} onChoose={onChoose} pays={{ coins: COINS, draw: amount => <b>{amount} coins</b> }} />)
  return { onChoose, view }
}
const all = () => screen.queryByRole('button', { name: 'All ways to answer' })
const rows = () => within(screen.getByRole('menu', { name: 'How to answer' })).getAllByRole('menuitemradio')

it('goes to the other way with one press', () => {
  const { onChoose } = key()
  fireEvent.click(screen.getByRole('button', { name: 'Type it instead' }))
  expect(onChoose).toHaveBeenLastCalledWith('typed')
})

it('leads from a quiet way back to saying it', () => {
  const { onChoose } = key({ used: ['picked'] })
  fireEvent.click(screen.getByRole('button', { name: 'Say it instead' }))
  expect(onChoose).toHaveBeenLastCalledWith('said')
})

it('opens all four with what each of them brings, and closes with the choice', () => {
  const { onChoose } = key()
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.click(all()!)
  expect(rows().map(row => row.textContent)).toEqual([
    'Say itAloud, in your own words5 coins', 'Type itIn your own words, on the keyboard4 coins', 'Build itPut the words in order, and turn them to the right form3 coins', 'Pick itFind a line that answers2 coins',
  ])
  expect(rows()[0]).toHaveFocus()
  expect(rows()[0]).toHaveAttribute('aria-checked', 'true')
  fireEvent.keyDown(rows()[0], { key: 'ArrowUp' })
  expect(rows()[3]).toHaveFocus()
  fireEvent.click(rows()[3])
  expect(onChoose).toHaveBeenLastCalledWith('picked')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(all()).toHaveFocus()
})

it('is put away by Escape, by a press beside it, and as soon as something is recorded', () => {
  const { view, onChoose } = key()
  fireEvent.click(all()!)
  fireEvent.keyDown(rows()[0], { key: 'Escape' })
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.click(all()!)
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.click(all()!)
  view.rerender(<AnswerKey here={waysHere({ used: [], hidden: [] }, 'heard')} saying="heard" disabled onChoose={onChoose} />)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(all()).toBeDisabled()
  expect(onChoose).not.toHaveBeenCalled()
})

it.each([['no-microphone', 'There is no microphone here'], ['not-heard', 'Nobody hears this language yet']] as const)('says why nothing can be said: %s', (saying, why) => {
  key({ hidden: ['built', 'picked'] }, saying)
  // Two ways need no card, but one of them is closed.
  fireEvent.click(all()!)
  expect(rows()[0]).toBeDisabled()
  expect(rows()[0]).toHaveTextContent(why)
  expect(rows()[1]).toHaveFocus()
})

it('warns where somebody is mostly misheard, and lets them speak', () => {
  const { onChoose } = key({}, 'misheard')
  fireEvent.click(all()!)
  expect(rows()[0]).toHaveTextContent('Often misheard in this language')
  fireEvent.click(rows()[0])
  expect(onChoose).toHaveBeenLastCalledWith('said')
})

it('is only as much as is needed: two ways go back and forth, and one needs no key', () => {
  const { view } = key({ hidden: ['built', 'picked'] })
  expect(screen.getByRole('button', { name: 'Type it instead' })).toBeInTheDocument()
  expect(all()).toBeNull()
  view.unmount()
  key({ hidden: ['typed', 'built', 'picked'] })
  expect(screen.queryAllByRole('button')).toHaveLength(0)
})
