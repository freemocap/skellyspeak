// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { ReadingActionsContext, ReadingLookupContext, ReadingScopeContext } from '../../../../components/reading/ReadingContext'
import { ReadingPreferencesContext } from '../../../../components/reading/ReadingPreferences'
import { PickLines, type Script } from './PickLines'

vi.mock('../../../../platform/ipc/tauri', async original => ({ ...await original<object>(), languageFor: () => null }))

const LATIN: Script = { lang: 'es', dir: 'ltr' }, ARABIC: Script = { lang: 'ar', dir: 'rtl' }
const NOTHING = { meanings: false, sounds: false }, ALL = { meanings: true, sounds: true }
const lookup = vi.fn(), actions = { inspect: vi.fn(), speak: vi.fn(), stop: vi.fn(), speaking: null }
/** As in a talk where words can be looked up and read aloud, for somebody whose messages always show whatever they can. */
const Talk = ({ children }: { children: ReactNode }) => <ReadingPreferencesContext value={{ autoTranslate: true, alwaysRomanize: true, alwaysPronunciation: true }}>
  <ReadingActionsContext value={actions}><ReadingLookupContext value={lookup}><ReadingScopeContext value={{ language: 'spanish', variety: null, explanation: 'english', explanationVariety: null }}>
    {children}
  </ReadingScopeContext></ReadingLookupContext></ReadingActionsContext></ReadingPreferencesContext>

function lines(given: Partial<ComponentProps<typeof PickLines>> = {}) {
  vi.clearAllMocks()
  const onPick = vi.fn(), onMiss = vi.fn()
  const picking = (now: typeof given = {}) => <PickLines lines={ANSWER_LINES.spanish.pick.lines} script={LATIN} shown={NOTHING} disabled={false} onPick={onPick} onMiss={onMiss} {...given} {...now} />
  const view = render(picking(), { wrapper: Talk })
  return { onPick, onMiss, change: (now: typeof given) => view.rerender(picking(now)) }
}
const text = (item: HTMLElement) => item.querySelector('[data-phrase-source]')!.textContent!
/** A line, one of the buttons on it, and the one that says it. */
const line = (start: string) => screen.getAllByRole('listitem').find(item => text(item).startsWith(start))!
const tool = (start: string, name: string | RegExp) => within(line(start)).getByRole('button', { name })
const say = (start: string) => tool(start, /^Say: /)

it('sends a line that answers', () => {
  const { onPick, onMiss } = lines()
  expect(screen.getAllByRole('listitem').map(text)).toEqual(['Es café de aquí, local.', 'Un café americano, por favor.', 'El café cierra a las ocho.', 'Prefiero un chocolate bien caliente.'])
  fireEvent.click(say('Un café'))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Un café americano, por favor.', 0)
  expect(onMiss).not.toHaveBeenCalled()
})

it('is a message of the chat with its tools, except for those that need somebody to have said it', () => {
  const { onPick } = lines()
  for (const item of screen.getAllByRole('listitem')) {
    expect(item.querySelectorAll('.msg.chat-message')).toHaveLength(1)
    expect([...item.querySelectorAll('.message-tools button')].map(button => button.getAttribute('aria-label'))).toEqual(['Play', 'Translate', 'Words', 'Pronunciation', `Say: ${text(item)}`])
  }
  fireEvent.click(tool('Un café', 'Play'))
  expect(actions.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Un café americano, por favor.' }))
  fireEvent.click(tool('Un café', 'Translate'))
  expect(line('Un café')).toHaveTextContent('A coffee, please.')
  expect(line('El café')).not.toHaveTextContent('The café closes at eight.')
  expect(onPick).not.toHaveBeenCalled()
})

it('does not send one that answers something else, but says what', () => {
  const { onPick, onMiss } = lines()
  fireEvent.click(say('Es café'))
  expect(onPick).not.toHaveBeenCalled()
  expect(onMiss).toHaveBeenCalledOnce()
  expect(say('Es café')).toBeDisabled()
  expect(line('Es café')).toHaveTextContent('It is coffee from around here.')
  expect(screen.getByRole('status')).toHaveTextContent('It answers: Where does the coffee come from?')
  // The others stay as they were, and it is counted that there was one before.
  expect(line('El café')).toHaveTextContent(/^El café cierra a las ocho\.$/)
  fireEvent.click(say('El café'))
  fireEvent.click(say('Prefiero'))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Prefiero un chocolate bien caliente.', 2)
})

it('shows what every line means and how it is read as the switches have it, whatever messages show', () => {
  const { lines: arabic } = ANSWER_LINES.arabic.pick, [bidi] = arabic.filter(({ text }) => text.startsWith('بدي'))
  const { change } = lines({ lines: arabic, script: ARABIC })
  expect(line('بدي').querySelector('.msg')).toHaveClass('rtl')
  expect(line('بدي')).toHaveTextContent(new RegExp(`^${bidi.text}$`))
  change({ shown: ALL })
  for (const one of arabic) {
    expect(line(one.text)).toHaveTextContent(one.meaning)
    if (one.romanized) expect(line(one.text)).toHaveTextContent(one.romanized)
  }
  // One of them can still be put away by itself, and comes back with all the others.
  fireEvent.click(tool('بدي', 'Translate'))
  expect(line('بدي')).not.toHaveTextContent(bidi.meaning)
  expect(line('بدي')).toHaveTextContent(bidi.romanized!)
  change({ shown: NOTHING })
  expect(line('بدي')).not.toHaveTextContent(bidi.romanized!)
  change({ shown: { meanings: true, sounds: false } })
  expect(line('بدي')).toHaveTextContent(bidi.meaning)
  expect(line('بدي')).not.toHaveTextContent(bidi.romanized!)
})

it('asks for what is not known of a line when its own tool is pressed, and never for a switch', async () => {
  const { change } = lines({ lines: [{ text: '¡Hola!', romanized: null, meaning: '', answers: true, instead: null }], shown: ALL })
  lookup.mockResolvedValue({ translation: 'Hello!', gloss: null })
  change({ shown: NOTHING })
  change({ shown: ALL })
  expect(lookup).not.toHaveBeenCalled()
  fireEvent.click(tool('¡Hola!', 'Translate'))
  await waitFor(() => expect(line('¡Hola!')).toHaveTextContent('Hello!'))
  expect(lookup).toHaveBeenCalledOnce()
  expect(lookup.mock.lastCall![0]).toMatchObject({ text: '¡Hola!', aid: 'translation' })
})

it('says that something in a line is for the learner to write, and reads out the rest', () => {
  const { onPick } = lines({ lines: [{ text: 'Me llamo …', romanized: null, meaning: 'My name is …', answers: true, instead: null }] })
  expect(line('Me llamo')).toHaveTextContent('You write the rest')
  fireEvent.click(tool('Me llamo', 'Play'))
  expect(actions.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Me llamo' }))
  fireEvent.click(say('Me llamo'))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Me llamo …', 0)
})

it('lets its words be looked up like any others, without saying the line', () => {
  const { onPick } = lines()
  lookup.mockReturnValue(new Promise(() => {}))
  const word = tool('Un café', 'americano')
  fireEvent.click(word)
  expect(word).toHaveAttribute('aria-expanded', 'true')
  expect(onPick).not.toHaveBeenCalled()
})

it('waits while something is on its way', () => {
  const { onPick } = lines({ disabled: true })
  fireEvent.click(say('Un café'))
  expect(onPick).not.toHaveBeenCalled()
})
