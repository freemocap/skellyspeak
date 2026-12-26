// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { wordsAt } from '../../../../../tests/fixtures/words-to-build'
import type { WordsToBuild } from '../../../../generated/contracts'
import { BuildLine } from './BuildLine'
import type { Script } from './PickLines'
import type { FormsState } from './WordForms'

const SPANISH: Script = { lang: 'es', dir: 'ltr', latin: false }
function game({ words = ANSWER_LINES.spanish.build, forms = 'there' as FormsState, meanings = false, disabled = false, script = SPANISH }: { words?: WordsToBuild; forms?: FormsState; meanings?: boolean; disabled?: boolean; script?: Script } = {}) {
  const onSend = vi.fn(), onAgain = vi.fn()
  const table = (words: WordsToBuild, forms: FormsState) => <BuildLine words={words} forms={forms} script={script} meanings={meanings} disabled={disabled} onAgain={onAgain} onSend={onSend} />
  const view = render(table(words, forms))
  return { onSend, onAgain, change: (words: WordsToBuild, forms: FormsState) => view.rerender(table(words, forms)) }
}
const tray = () => within(screen.getByRole('group', { name: 'Words to build with' }))
const line = () => [...document.querySelectorAll<HTMLElement>('.placed > .tile')]
const words = () => line().map(tile => tile.querySelector('.answer-text')!.textContent)
const forms = () => within(screen.getByRole('group', { name: 'Its other forms' })).getAllByRole('button')
const send = () => screen.getByRole('button', { name: 'Send this line' })
const put = (...names: RegExp[]) => { for (const name of names) fireEvent.click(tray().getAllByRole('button', { name }).at(-1)!, { detail: 1 }) }
const turn = (form: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: 'Its other forms' })).getByRole('button', { name: form }))

it('lays out many words by what they are good for, and leaves them there', () => {
  const { onSend } = game()
  expect(['Short answers', 'Doing', 'Things', 'How and when', 'Little words'].map(kind => tray().getAllByRole('group').some(group => group.getAttribute('aria-label') === kind))).toEqual([true, true, true, true, true])
  expect(tray().getAllByRole('button').length).toBeGreaterThan(20)
  expect(send()).toBeDisabled()
  put(/^el$/, /^chocolate$/, /^con$/, /^el$/)
  expect(words()).toEqual(['el', 'chocolate', 'con', 'el'])
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('El chocolate con el.')
})

it('turns the word that was put down last, at every time it has', () => {
  const { onSend } = game()
  put(/^querer$/)
  // The forms are there at once, with what each of them means, and nothing has to be opened.
  expect(forms().map(form => form.textContent)).toEqual(['quieroI want', 'quieresyou want', 'quierehe, she wants', 'queremoswe want', 'quierenthey, you all want', 'quererto want'])
  expect(forms().at(-1)).toHaveAttribute('aria-pressed', 'true')
  turn(/^quiero/)
  expect(words()).toEqual(['quiero'])
  expect(forms()[0]).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('radio', { name: 'Before' }))
  turn(/^quisimos/)
  put(/^pan$/)
  // A noun has no times.
  expect(screen.queryByRole('radio', { name: 'Before' })).toBeNull()
  turn(/^panes/)
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Quisimos panes.')
})

it('goes back to any word of the line, takes it out, and says when there is nothing to change', () => {
  game()
  put(/^querer$/, /^pan$/, /^hoy$/)
  expect(document.querySelector('.build-note')).toHaveTextContent('hoy never changes')
  fireEvent.click(line()[0])
  expect(line()[0]).toHaveAttribute('aria-pressed', 'true')
  turn(/^quieres/)
  expect(words()).toEqual(['quieres', 'pan', 'hoy'])
  fireEvent.click(screen.getByRole('button', { name: 'Take it out' }))
  expect(words()).toEqual(['pan', 'hoy'])
  // The word beside it is next, so that nobody has to choose again.
  expect(line()[0]).toHaveAttribute('aria-pressed', 'true')
})

it('moves words with the arrow keys, the way the language is written', () => {
  game()
  put(/^un$/, /^chocolate$/, /^caliente$/)
  const press = (at: number, key: string) => fireEvent.keyDown(line()[at], { key })
  press(2, 'ArrowLeft')
  expect(words()).toEqual(['un', 'caliente', 'chocolate'])
  press(0, 'ArrowLeft')
  expect(words()).toEqual(['un', 'caliente', 'chocolate'])
  press(0, 'Delete')
  expect(words()).toEqual(['caliente', 'chocolate'])
})

it('goes the other way from right to left', () => {
  game({ words: ANSWER_LINES.arabic.build, script: { lang: 'ar', dir: 'rtl', latin: false } })
  put(/^بِدِّي$/, /^قَهْوِة$/)
  fireEvent.keyDown(line()[0], { key: 'ArrowLeft' })
  expect(words()).toEqual(['قَهْوِة', 'بِدِّي'])
})

it('asks or says, and sets off what stands by itself unless that is taken away', () => {
  const { onSend } = game()
  fireEvent.click(tray().getAllByRole('button', { name: /^no$/ })[0], { detail: 1 })
  put(/^tener$/); turn(/^tienes/); put(/^pan$/)
  fireEvent.click(screen.getByRole('switch', { name: 'You ask something' }))
  fireEvent.click(send())
  expect(onSend).toHaveBeenLastCalledWith('¿No, tienes pan?')
  fireEvent.click(screen.getByRole('button', { name: 'A short pause' }))
  fireEvent.click(screen.getByRole('switch', { name: 'You ask something' }))
  fireEvent.click(send())
  expect(onSend).toHaveBeenLastCalledWith('No tienes pan.')
})

it('has a blank paper for a name or whatever does not lie there', () => {
  const { onSend } = game({ words: { ...ANSWER_LINES.spanish.build, ideas: [{ text: 'Yo soy …', meaning: 'I am …' }] } })
  fireEvent.click(within(screen.getByRole('group', { name: 'Ideas' })).getByRole('button', { name: 'I am …' }))
  put(/^yo$/, /^ser$/); turn(/^soy/)
  put(/^Your own word$/)
  // Nothing can be sent while something is missing, and it is written right there.
  const field = screen.getByRole('textbox', { name: 'A word of your own' })
  expect(field).toHaveFocus()
  expect(words()).toEqual(['yo', 'soy', '…'])
  expect(send()).toBeDisabled()
  fireEvent.change(field, { target: { value: 'Ana' } })
  expect(words()).toEqual(['yo', 'soy', 'Ana'])
  expect(document.querySelector('.build-goal')).toHaveAttribute('data-reached')
  fireEvent.click(line()[0])
  fireEvent.click(line()[2])
  expect(screen.getByRole('textbox', { name: 'A word of your own' })).toHaveValue('Ana')
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Yo soy Ana.')
})

it('has ideas for whoever does not know what to say, and notices when one of them is said', () => {
  game()
  const ideas = screen.getByRole('group', { name: 'Ideas' })
  fireEvent.click(within(ideas).getByRole('button', { name: 'With milk, please' }))
  const goal = () => document.querySelector<HTMLElement>('.build-goal')!
  expect(goal()).toHaveTextContent('With milk, please')
  put(/^con$/, /^leche$/)
  expect(goal()).not.toHaveAttribute('data-reached')
  put(/^por favor$/)
  expect(goal()).toHaveAttribute('data-reached')
  fireEvent.click(screen.getByRole('button', { name: 'Say something else' }))
  expect(goal()).toBeNull()
})

it('can be used before the forms are there, and asks for them once more if they are lost', () => {
  const { first, whole } = wordsAt(ANSWER_LINES.spanish.build, 'absolute_zero')
  const { onAgain, onSend, change } = game({ words: first, forms: 'coming', meanings: true })
  put(/^quieroI want$/)
  expect(screen.getByText('Its other forms are on their way…')).toBeInTheDocument()
  change(first, 'failed')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(onAgain).toHaveBeenCalledOnce()
  // What lies in the line stays there when they come, and can be turned then.
  change(whole, 'there')
  expect(forms()[0]).toHaveAttribute('aria-pressed', 'true')
  turn(/^queremos/)
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Queremos.')
})

it('waits while something is on its way', () => {
  game({ disabled: true })
  expect(tray().getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true)
})
