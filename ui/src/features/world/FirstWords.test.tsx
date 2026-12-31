// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative } from '../../../tests/fixtures/native'
import { worldCatalog } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { ReadingActionsContext, ReadingScopeContext, speechKey, type ReadingScope, type ReadingSelection } from '../../components/reading/ReadingContext'
import { phrasesFor } from '../../domain/world/phrasebook'
import { languageFor, loadLanguages } from '../../platform/ipc/tauri'
import { FirstWords } from './FirstWords'

const VARIETY = 'arabic-levantine'
const phrases = phrasesFor(worldCatalog.phrasebook, 'arabic', VARIETY)!
const name = phrases.groups[0].phrases.find(phrase => phrase.text.includes('…'))!
beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  answerNative(() => ({ languages: bundledLanguages }))
  await loadLanguages()
})

/** The words of an Arabic village, while the rest of the app is on Spanish. */
function show(speaking: string | null = null) {
  const scope = { language: 'spanish', variety: 'spanish-mexico', context: '' } as unknown as ReadingScope
  const actions = { inspect: vi.fn(), speak: vi.fn<(selection: ReadingSelection) => void>(), stop: vi.fn(), speaking }
  render(<I18nProvider locale="english"><ReadingActionsContext value={actions}><ReadingScopeContext value={scope}>
    <FirstWords phrases={phrases} language={languageFor('arabic', VARIETY)!} varietyId={VARIETY} />
  </ReadingScopeContext></ReadingActionsContext></I18nProvider>)
  return actions
}
/** Its words can be looked up one by one, so it is found by all of them together. */
const line = () => screen.getAllByRole('listitem').find(item => item.textContent.startsWith(name.text))!

describe('the first words', () => {
  it('open one group at a time, the first to begin with', () => {
    show()
    const groups = [...document.querySelectorAll('details')]
    expect(groups.map(group => group.open)).toEqual(phrases.groups.map((_, index) => index === 0))
    expect(new Set(groups.map(group => group.getAttribute('name'))).size).toBe(1)
  })

  it('are read aloud in the language of the village, without the mark for a missing word', () => {
    const { speak } = show()
    const said = name.text.replace(/\s*…/, '')
    expect(said).not.toBe(name.text)
    fireEvent.click(within(line()).getByRole('button', { name: `Read aloud: ${said}` }))
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: said, scope: expect.objectContaining({ language: 'arabic', variety: VARIETY }) }))
  })

  it('stop when the one being read is pressed again', () => {
    const said = name.text.replace(/\s*…/, '')
    const scope = { language: 'arabic', variety: VARIETY, context: '' } as unknown as ReadingScope
    const { speak, stop } = show(speechKey({ text: said, start: 0, end: said.length, scope }))
    fireEvent.click(within(line()).getByRole('button', { name: 'Stop reading', pressed: true }))
    expect(stop).toHaveBeenCalledOnce()
    expect(speak).not.toHaveBeenCalled()
  })

  it('say what they mean and how they sound, and are only to be read here', () => {
    show()
    expect(line().querySelector('.line-roman')).toHaveTextContent(name.romanized!)
    expect(line().querySelector('.line-meaning')).toHaveTextContent(name.meaning)
    // To hear it, and its one word to look up.
    expect(within(line()).getAllByRole('button').map(button => button.textContent)).toEqual(['', name.text.replace(/\s*…/, '')])
    expect(within(line()).queryByRole('button', { name: `Say: ${name.text}` })).toBeNull()
  })
})
