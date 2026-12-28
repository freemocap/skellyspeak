// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { createWorldStandIn, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useSettingsStore } from '../../../state/settings/settings'
import { usePaceStore } from '../../../state/world/pace'
import { useWorldStore } from '../../../state/world/world'
import type { Settings } from '../../../types'
import { PaceScreen } from './PaceScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
const openExternalLink = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/ipc/external-link', () => ({ openExternalLink }))
const playEffect = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/audio/world/world-sound', () => ({ playEffect }))

const SPANISH = { languageId: 'spanish', varietyId: 'spanish-mexico' }
let stand: WorldStandIn, native: NativeStandIn
const setPacing = vi.fn(async (pacing: Settings['pacing']) => { useSettingsStore.setState({ settings: { ...useSettingsStore.getState().settings!, pacing } }); stand.pace.setNumbers(pacing) })

async function open(options: StandInOptions = {}, before = () => {}) {
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], ...options })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
  before()
  render(<I18nProvider locale="english"><PaceScreen /></I18nProvider>)
  act(() => usePaceStore.getState().show(SPANISH))
  return await waitFor(() => { const page = screen.getByRole('dialog', { name: 'Difficulty' }); expect(side('Comprehension')).toBeInTheDocument(); return page })
}
const side = (name: string) => screen.getByRole('region', { name })
const step = (name: string, of = 'Comprehension') => within(side(of)).getByRole('radio', { name })
/** So many talks, one after the other, each with these messages. */
const talks = (many: number, ...messages: object[]) => {
  for (let nth = 0; nth < many; nth += 1) {
    const conversationId = `talk-${count += 1}`
    stand.pace.begin(SPANISH, conversationId)
    for (const message of messages) stand.pace.shows(SPANISH, { turnId: '', said: '', to: 'Carmen', conversationId, ...message })
  }
}
let count = 0
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.clearAllMocks()
  usePaceStore.setState({ reports: {}, open: null, busy: false, error: null })
  useSettingsStore.setState({ settings: { target_language: 'spanish' } as Settings, savingPreference: false, setPacing })
})

it('shows only the name of the step one stands on where they would run into each other', async () => {
  const wide = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const nth = [...this.parentElement?.parentElement?.children ?? []].indexOf(this.parentElement!)
    return this.matches('.pace-step > span') ? new DOMRect(nth * 60, 0, 70, 12) : new DOMRect()
  })
  await open({ stands: [1, 0] })
  const names = within(side('Comprehension')).getByRole('radiogroup')
  expect(names).toHaveAttribute('data-crowded')
  // Whoever has it read aloud still hears all of them.
  expect(within(names).getAllByRole('radio').map(one => one.textContent)).toEqual(['Absolute zero', 'Beginner', 'Intermediate', 'Advanced', 'Fluent'])
  wide.mockRestore()
})

it('shows where the learner stands on both sides, and how many good talks it is to the next step', async () => {
  await open({ stands: [1, 0] }, () => talks(1, {}, {}, { lookedUp: 1 }))
  expect(step('Beginner')).toBeChecked()
  // What a step is like stands in its tip.
  expect(within(side('Comprehension')).getByRole('heading')).toHaveAttribute('title', 'Short sentences, everyday words')
  expect(side('Comprehension')).toHaveTextContent('Good talks: 1 of 2')
  expect(side('Speaking')).toHaveTextContent('Good talks: 1 of 2')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('leaves somebody where they are, however often they ask for help', async () => {
  await open({ stands: [1, 1] }, () => talks(5, { lookedUp: 3 }, { translated: true }, { lost: true }, { given: true }))
  expect(step('Beginner')).toBeChecked()
  expect(screen.getByRole('region', { name: 'Rules' })).toHaveTextContent('Help is free')
  expect(screen.getByRole('region', { name: 'History' })).toHaveTextContent(/Carmen.*Comprehension 1 good, 3 with help/)
  expect(screen.getByRole('region', { name: 'History' })).not.toHaveTextContent('▼')
})

it('has a place of its own for every variety, and leads from one to the other', async () => {
  const ARABIC = { languageId: 'arabic', varietyId: 'arabic-levantine' }
  await open({ stands: [2, 1] }, () => { stand.pace.steer({ ...ARABIC, steer: { kind: 'place', side: 'understanding', step: 1 } }) })
  expect(screen.getByRole('dialog', { name: 'Difficulty' })).toHaveTextContent('Spanish · Mexico')
  fireEvent.click(screen.getByRole('button', { name: 'Arabic · Levantine: Beginner' }))
  await waitFor(() => expect(step('Beginner')).toBeChecked())
  expect(screen.getByRole('button', { name: 'Spanish · Mexico: Intermediate' })).toBeInTheDocument()
})

it('puts them on any step they press, and stays there if that is what they want', async () => {
  await open()
  fireEvent.click(step('Advanced'))
  await waitFor(() => expect(step('Advanced')).toBeChecked())
  expect(playEffect).toHaveBeenLastCalledWith({ kind: 'climb' })
  expect(screen.getByRole('radio', { name: 'Adaptive' })).toBeChecked()
  fireEvent.click(step('A reason', 'Speaking'))
  await waitFor(() => expect(step('A reason', 'Speaking')).toBeChecked())
  fireEvent.click(screen.getByRole('radio', { name: 'Fixed' }))
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Fixed' })).toBeChecked())
  expect(stand.pace.view(SPANISH)).toMatchObject({ follows: false, chosen: 'advanced' })
  // One choice is all there is then: what they ask for goes with it.
  expect(within(side('Speaking')).queryByRole('radio')).toBeNull()
  fireEvent.click(step('Absolute zero'))
  await waitFor(() => expect(stand.pace.view(SPANISH).chosen).toBe('absolute_zero'))
  await waitFor(() => expect(playEffect).toHaveBeenLastCalledWith({ kind: 'descend' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Adaptive' }))
  await waitFor(() => expect(stand.pace.view(SPANISH).follows).toBe(true))
  expect(native.asked('steer_pace').at(-1)).toEqual({ sessionId: 'fixture-session', input: { ...SPANISH, steer: { kind: 'follow' } } })
})

it('goes as fast as the learner sets it', async () => {
  await open({ stands: [1, 1] })
  const rules = () => screen.getByRole('region', { name: 'Rules' })
  expect(rules()).toHaveTextContent('Level up 2 good talks in a row')
  for (const [speed, name, talks] of [['fast', 'Fast', '1 good talk'], ['slow', 'Slow', '3 good talks in a row']]) {
    fireEvent.click(within(rules()).getByRole('radio', { name }))
    await waitFor(() => expect(rules()).toHaveTextContent(`Level up ${talks}`))
    expect(setPacing).toHaveBeenLastCalledWith({ speed })
  }
  // Whoever stays at a level needs no rules.
  fireEvent.click(screen.getByRole('radio', { name: 'Fixed' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Rules' })).toBeNull())
})

it('tells how every talk went, and what came of it', async () => {
  await open({ stands: [1, 0] }, () => { talks(2, {}, {}); talks(2, { unclear: true }, { unclear: true }); talks(1) })
  const history = screen.getByRole('region', { name: 'History' })
  expect(within(history).getAllByRole('listitem').filter(one => one.dataset.way).map(one => one.textContent!.replace(/\d+\/.*$/, ''))).toEqual(['▼Speaking: A wordHard talks', '▲Speaking: A sentenceGood talks', '▲Comprehension: IntermediateGood talks', '▲Comprehension: BeginnerYour choice'])
  expect(history).toHaveTextContent('Speaking 2 went wrong')
})

it('shows word for word what the AI is told, and where all of it comes from', async () => {
  await open({ stands: [1, 0] })
  // Both wait behind one press each.
  const fold = (title: string) => { const found = screen.getByText(title).closest('details')!; expect(found.open).toBe(false); found.open = true; return found }
  const told = fold('AI prompt')
  expect([...told.querySelectorAll('details details[open]')].map(open => open.textContent)).toEqual(['BeginnerHow to talk at beginner.', 'A wordHow to ask for a word.'])
  const why = within(fold('Sources'))
  expect(why.getAllByRole('listitem').map(line => line.textContent)).toEqual(['Up-down method of hearing tests Levitt 1971', 'Games that adapt are played up to 9% longer. Xue et al. 2017', 'Source code'])
  for (const [name, address] of [['Levitt 1971', 'https://doi.org/10.1121/1.1912375'], ['Xue et al. 2017', 'https://doi.org/10.1145/3041021.3054170']]) {
    fireEvent.click(why.getByRole('button', { name }))
    expect(openExternalLink).toHaveBeenLastCalledWith(address)
  }
})
