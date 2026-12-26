// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { BuildLine } from './BuildLine'
import type { Script } from './PickLines'

function game({ language = 'spanish', easy = false, meanings = false, disabled = false, script = { lang: 'es', dir: 'ltr', latin: false } as Script } = {}) {
  const onSend = vi.fn()
  render(<BuildLine lines={ANSWER_LINES[language].build} seed="message" script={script} easy={easy} meanings={meanings} disabled={disabled} onSend={onSend} />)
  return onSend
}
const tray = () => within(screen.getByRole('group', { name: 'Words to build with' }))
const line = () => within(screen.getByRole('group', { name: 'Your line' }))
const words = () => line().queryAllByRole('button').map(button => button.textContent)
const send = () => screen.getByRole('button', { name: 'Send this line' })
/** Puts a word into the line, whichever of its forms lies on top. */
const put = (...forms: RegExp[]) => { for (const form of forms) fireEvent.click(tray().getAllByRole('button', { name: form })[0], { detail: 1 }) }

it('puts words together, in the order they are pressed', () => {
  const onSend = game({ easy: true })
  expect(line().getByText('Press words, in the order you would say them')).toBeInTheDocument()
  expect(send()).toBeDisabled()
  put(/^un$/, /^chocolate$/, /^caliente$/)
  expect(words()).toEqual(['un', 'chocolate', 'caliente'])
  // Each word is there once, and leaves its place behind.
  expect(tray().queryByRole('button', { name: /^un$/ })).toBeNull()
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Un chocolate caliente')
})

it('turns a word in the line to another form, and puts it back', () => {
  const onSend = game()
  put(/^(quiero|quiere|quieren)$/, /^(un|una)$/, /^chocolate$/, /^caliente$/, /^por favor$/)
  const turn = (at: number, form: RegExp) => {
    fireEvent.click(line().getAllByRole('button')[at])
    fireEvent.click(within(document.querySelector<HTMLElement>('.turn-card')!).getByRole('button', { name: form }))
    expect(document.querySelector('.turn-card')).toBeNull()
  }
  turn(0, /^quiero/); turn(1, /feminine/)
  expect(words()).toEqual(['quiero', 'una', 'chocolate', 'caliente', 'por favor'])
  fireEvent.click(send())
  // A line of the book keeps its marks, with the form that was chosen in it.
  expect(onSend).toHaveBeenLastCalledWith('Quiero una chocolate caliente, por favor.')
  turn(1, /^Put it back/)
  expect(words()).toEqual(['quiero', 'chocolate', 'caliente', 'por favor'])
  expect(tray().getByRole('button', { name: /^una$/ })).toBeEnabled()
})

it('moves words with the arrow keys, the way the language is written', () => {
  game({ easy: true })
  put(/^un$/, /^chocolate$/, /^caliente$/)
  const press = (at: number, key: string) => fireEvent.keyDown(line().getAllByRole('button')[at], { key })
  press(2, 'ArrowLeft')
  expect(words()).toEqual(['un', 'caliente', 'chocolate'])
  press(0, 'ArrowLeft')
  expect(words()).toEqual(['un', 'caliente', 'chocolate'])
  press(0, 'Delete')
  expect(words()).toEqual(['caliente', 'chocolate'])
})

it('goes the other way from right to left', () => {
  game({ language: 'arabic', easy: true, script: { lang: 'ar', dir: 'rtl', latin: false } })
  put(/^بدي$/, /^قهوة$/)
  fireEvent.keyDown(line().getAllByRole('button')[0], { key: 'ArrowLeft' })
  expect(words()).toEqual(['قهوة', 'بدي'])
})

it('is easy at the very beginning: every word is right and says what it means', () => {
  game({ easy: true, meanings: true })
  put(/^quieroI want$/)
  expect(document.querySelector('[data-turns]')).toBeNull()
  // It can still be put back.
  fireEvent.click(line().getByRole('button'))
  expect(within(document.querySelector<HTMLElement>('.turn-card')!).getAllByRole('button').map(button => button.textContent)).toEqual(['Put it back'])
})

it('waits while something is on its way', () => {
  game({ easy: true, disabled: true })
  expect(tray().getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true)
})
