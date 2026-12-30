// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { act, useState, type ComponentProps } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { wordsAt } from '../../../../../tests/fixtures/words-to-build'
import { possible } from '../../../../domain/conversation/building'
import type { LineIdea, WordsToBuild } from '../../../../generated/contracts'
import { useLineHelpStore, useShownHelp } from '../../../../state/settings/line-help'
import { HelpSwitches } from '../../../../components/reading/HelpSwitches'
import { BuildLine } from './BuildLine'
import { Goals } from './IdeasShelf'
import type { Script } from './PickLines'
import type { FormsState } from './WordForms'

const SPANISH: Script = { lang: 'es', dir: 'ltr' }
beforeEach(() => { localStorage.clear(); useLineHelpStore.setState({ meanings: null, sounds: null }) })
afterEach(() => { vi.restoreAllMocks() })
/** The words with the ideas for them, and with the help that somebody has turned on. */
function Table(props: Omit<ComponentProps<typeof BuildLine>, 'shown' | 'goal' | 'onDropGoal'>) {
  const shown = useShownHelp({ meanings: false, sounds: false })
  const [goal, setGoal] = useState<LineIdea | null>(null)
  return <><Goals ideas={possible(props.words)} goal={goal} onGoal={setGoal} /><BuildLine {...props} goal={goal} onDropGoal={() => setGoal(null)} shown={shown} /><HelpSwitches shown={shown} onShow={useLineHelpStore.getState().show} letters /></>
}
function game({ words = ANSWER_LINES.spanish.build, forms = 'there' as FormsState, disabled = false, script = SPANISH }: { words?: WordsToBuild; forms?: FormsState; disabled?: boolean; script?: Script } = {}) {
  const onSend = vi.fn(), onAgain = vi.fn()
  const table = (words: WordsToBuild, forms: FormsState) => <Table words={words} forms={forms} script={script} disabled={disabled} onAgain={onAgain} onSend={onSend} />
  const view = render(table(words, forms))
  return { onSend, onAgain, change: (words: WordsToBuild, forms: FormsState) => view.rerender(table(words, forms)) }
}
const tray = () => within(screen.getByRole('group', { name: 'Words to build with' }))
const placed = () => [...document.querySelectorAll<HTMLElement>('.placed > .tile')]
const wordOf = (tile: HTMLElement) => tile.querySelector<HTMLElement>('.reading-word')!
const grip = (tile: HTMLElement) => tile.querySelector<HTMLElement>('.tile-grip')!
const line = () => placed().map(tile => tile.querySelector('input')?.value ?? wordOf(tile).textContent!.trim())
const send = () => screen.getByRole('button', { name: 'Send this line' })
/** Puts words into the line by their grips. */
const put = (...words: string[]) => { for (const word of words) fireEvent.click(tray().getAllByRole('button', { name: `Add ${word}` }).at(-1)!) }
const inTray = (word: string) => tray().getAllByRole('button', { name: word }).at(-1)!
const card = () => screen.getByRole('group', { name: 'Word help' })
const forms = () => within(within(card()).getByRole('group', { name: 'Its other forms' })).getAllByRole('button')
/** Opens a word of the line and turns it. */
const turn = (at: number, form: RegExp) => { fireEvent.click(wordOf(placed()[at])); fireEvent.click(forms().find(button => form.test(button.textContent!))!) }

it('lays out many words by what they are good for, and leaves them there', () => {
  const { onSend } = game()
  expect(['Short answers', 'Doing', 'Things', 'How and when', 'Little words'].map(kind => tray().getAllByRole('group').some(group => group.getAttribute('aria-label') === kind))).toEqual([true, true, true, true, true])
  expect(tray().getAllByRole('button', { name: /^Add / }).length).toBeGreaterThan(20)
  // Every kind has its name before its own words, and nothing else is among them.
  expect([...document.querySelectorAll('.build-kind')].map(kind => [...kind.children].map(part => part.className))).toEqual(Array(5).fill(['build-kind-name', 'build-kind-words']))
  expect(tray().queryByRole('tab')).toBeNull()
  // An empty line says what to do with it.
  expect(screen.getByRole('group', { name: 'Your line' })).toHaveTextContent('Press or drag words here')
  expect(send()).toBeDisabled()
  put('el', 'chocolate', 'con', 'el')
  expect(line()).toEqual(['el', 'chocolate', 'con', 'el'])
  expect(screen.queryByText('Press or drag words here')).toBeNull()
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('El chocolate con el.')
})

it('has one kind at a time behind its tab where there is little room, with all of them in their places', () => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360)
  game()
  const tab = (name: string) => screen.getByRole('tab', { name })
  const inSight = () => [...document.querySelectorAll('.build-shelf:not([data-away]) .build-kind')].map(kind => kind.getAttribute('aria-label'))
  expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual(['Short answers', 'Doing', 'Things', 'How and when', 'Little words'])
  expect(tab('Short answers')).toHaveAttribute('aria-selected', 'true')
  expect(inSight()).toEqual(['Short answers'])
  fireEvent.click(tab('Things'))
  expect(inSight()).toEqual(['Things'])
  // The others are only out of sight, so the tray stays as high as the highest of them.
  expect(document.querySelectorAll('.build-shelf')).toHaveLength(5)
  expect(document.querySelectorAll('.build-kind-name')).toHaveLength(0)
  // A word that does not lie there can be written from every tab.
  expect(document.querySelector('.build-shelf:not([data-away]) .tile-blank')).toBeInTheDocument()
  put('pan')
  expect(line()).toEqual(['pan'])
  fireEvent.keyDown(tab('Things'), { key: 'ArrowRight' })
  expect(inSight()).toEqual(['How and when'])
  expect(tab('How and when')).toHaveFocus()
})

it('opens a word like any other in a message, and only its grip puts it into the line', () => {
  game()
  fireEvent.click(inTray('querer'))
  expect(line()).toEqual([])
  expect(card()).toHaveTextContent('to want')
  fireEvent.click(within(card()).getByRole('button', { name: 'Add it' }))
  expect(line()).toEqual(['querer'])
  expect(screen.queryByRole('group', { name: 'Word help' })).toBeNull()
})

it('has every form of a word in its card, at every time, before it is used and after', () => {
  const { onSend } = game()
  fireEvent.click(inTray('querer'))
  expect(forms().map(form => form.textContent)).toEqual(['quieroI want', 'quieresyou want', 'quierehe, she wants', 'queremoswe want', 'quierenthey, you all want', 'quererto want'])
  fireEvent.click(forms()[0])
  expect(line()).toEqual(['quiero'])
  fireEvent.click(wordOf(placed()[0]))
  expect(forms()[0]).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(within(card()).getByRole('radio', { name: 'Before' }))
  fireEvent.click(forms().find(form => /^quisimos/.test(form.textContent!))!)
  put('pan')
  fireEvent.click(wordOf(placed()[1]))
  // A noun has no times.
  expect(within(card()).queryByRole('radio')).toBeNull()
  fireEvent.click(forms().find(form => /^panes/.test(form.textContent!))!)
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Quisimos panes.')
})

it('takes a word out by its grip, by its card and by the keyboard, and says when it never changes', () => {
  game()
  put('querer', 'pan', 'hoy', 'con')
  fireEvent.click(wordOf(placed()[2]))
  expect(card()).toHaveTextContent('hoy never changes')
  fireEvent.click(within(card()).getByRole('button', { name: 'Take it out' }))
  expect(line()).toEqual(['querer', 'pan', 'con'])
  fireEvent.click(screen.getByRole('button', { name: 'Take pan out' }))
  expect(line()).toEqual(['querer', 'con'])
  fireEvent.keyDown(grip(placed()[1]), { key: 'Delete' })
  expect(line()).toEqual(['querer'])
  expect(grip(placed()[0])).toHaveFocus()
})

it('moves words with the arrow keys, the way the language is written, but not from inside an open card', () => {
  game()
  put('un', 'chocolate', 'caliente')
  const press = (at: number, key: string) => fireEvent.keyDown(grip(placed()[at]), { key })
  press(2, 'ArrowLeft')
  expect(line()).toEqual(['un', 'caliente', 'chocolate'])
  press(0, 'ArrowLeft')
  expect(line()).toEqual(['un', 'caliente', 'chocolate'])
  fireEvent.click(wordOf(placed()[2]))
  fireEvent.keyDown(within(card()).getByRole('button', { name: 'Take it out' }), { key: 'ArrowLeft' })
  expect(line()).toEqual(['un', 'caliente', 'chocolate'])
})

it('goes the other way from right to left', () => {
  game({ words: ANSWER_LINES.arabic.build, script: { lang: 'ar', dir: 'rtl' } })
  put('بِدِّي', 'قَهْوِة')
  fireEvent.keyDown(grip(placed()[0]), { key: 'ArrowLeft' })
  expect(line()).toEqual(['قَهْوِة', 'بِدِّي'])
})

/** A tile is a thing of the interface: only the line itself runs the way its language does. */
it('keeps the grip of every word on the same side, whichever way the words run', () => {
  game({ words: ANSWER_LINES.arabic.build, script: { lang: 'ar', dir: 'rtl' } })
  // What stands in the empty line belongs to the app and runs its way.
  expect(document.querySelector('.build-words')).toHaveAttribute('dir', 'ltr')
  put('بِدِّي')
  expect(document.querySelector('.build-words')).toHaveAttribute('dir', 'rtl')
  for (const tile of document.querySelectorAll('.tile[data-tile]:not(.tile-blank)')) expect(tile).toHaveAttribute('dir', 'ltr')
  expect(screen.getByRole('group', { name: 'Words to build with' })).not.toHaveAttribute('dir')
})

it('asks or says, and sets off what stands by itself unless that is taken away', () => {
  const { onSend } = game()
  fireEvent.click(tray().getAllByRole('button', { name: 'Add no' })[0])
  put('tener'); turn(1, /^tienes/); put('pan')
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
  put('yo', 'ser'); turn(1, /^soy/)
  fireEvent.click(tray().getByRole('button', { name: 'Your own word' }))
  // Nothing can be sent while something is missing, and it is written right there in the line.
  const field = screen.getByRole('textbox', { name: 'A word of your own' })
  expect(field).toHaveFocus()
  expect(send()).toBeDisabled()
  fireEvent.change(field, { target: { value: 'Ana' } })
  // Writing on it moves nothing.
  fireEvent.keyDown(field, { key: 'ArrowLeft' }); fireEvent.keyDown(field, { key: 'Backspace' })
  expect(line()).toEqual(['yo', 'soy', 'Ana'])
  expect(document.querySelector('.build-goal')).toHaveAttribute('data-reached')
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Yo soy Ana.')
})

it('has ideas for whoever does not know what to say, beside the words, and notices when one of them is said', () => {
  game()
  const idea = () => within(screen.getByRole('group', { name: 'Ideas' })).getByRole('button', { name: 'With milk, please' })
  const goal = () => document.querySelector<HTMLElement>('.build-goal')!
  fireEvent.click(idea())
  expect(goal()).toHaveTextContent('With milk, please')
  expect(idea()).toHaveAttribute('aria-pressed', 'true')
  // Pressed again it is put away.
  fireEvent.click(idea())
  expect(goal()).toBeNull()
  fireEvent.click(idea())
  put('con', 'leche')
  expect(goal()).not.toHaveAttribute('data-reached')
  put('por favor')
  expect(goal()).toHaveAttribute('data-reached')
  fireEvent.click(screen.getByRole('button', { name: 'Say something else' }))
  expect(goal()).toBeNull()
})

it('shows what all of them mean and how they are read for whoever wants that, and remembers it', () => {
  const words = { ...ANSWER_LINES.arabic.build, words: ANSWER_LINES.arabic.build.words.map((word, at) => at === 0 ? { ...word, romanized: 'aywa' } : word) }
  game({ words, script: { lang: 'ar', dir: 'rtl' } })
  const under = (kind: string) => document.querySelectorAll(`.build-tray .saved-word > .${kind}`).length
  expect(under('wg')).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: 'Meanings' }))
  expect(under('wg')).toBe(words.words.length)
  expect(screen.getByRole('button', { name: 'Letters' })).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: 'Letters' }))
  expect(under('wroman')).toBe(words.words.filter(({ romanized }) => romanized).length)
  expect(JSON.parse(localStorage.getItem('skellyspeak:line-help')!)).toEqual({ meanings: true, sounds: true, ideas: false })
})

it('can be used before the forms are there, and asks for them once more if they are lost', () => {
  const { first, whole } = wordsAt(ANSWER_LINES.spanish.build, 'absolute_zero')
  const { onAgain, onSend, change } = game({ words: first, forms: 'coming' })
  put('quiero')
  fireEvent.click(wordOf(placed()[0]))
  expect(within(card()).getByText('Loading its forms…')).toBeInTheDocument()
  change(first, 'failed')
  fireEvent.click(within(card()).getByRole('button', { name: 'Try again' }))
  expect(onAgain).toHaveBeenCalledOnce()
  // What lies in the line stays there when they come, and can be turned then.
  change(whole, 'there')
  expect(forms()[0]).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(forms().find(form => /^queremos/.test(form.textContent!))!)
  fireEvent.click(send())
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Queremos.')
})

it('waits while something is on its way, and its words can still be read', () => {
  game({ disabled: true })
  expect(tray().getAllByRole('button', { name: /^Add / }).every(button => (button as HTMLButtonElement).disabled)).toBe(true)
  fireEvent.click(inTray('querer'))
  expect(card()).toHaveTextContent('to want')
})

it('gives a resting mouse the meaning, and nothing to press in its way', () => {
  vi.useFakeTimers()
  try {
    game()
    fireEvent.pointerEnter(wordOf(tray().getAllByRole('button', { name: 'querer' }).at(-1)!.closest<HTMLElement>('.tile')!).closest('.saved-word')!, { pointerType: 'mouse' })
    expect(screen.queryByRole('group', { name: 'Word help' })).toBeNull()
    act(() => { vi.advanceTimersByTime(400) })
    expect(card()).toHaveTextContent(/^to want$/)
    expect(card()).toHaveAttribute('data-glance')
    expect(within(card()).queryByRole('button')).toBeNull()
  } finally { vi.useRealTimers() }
})
