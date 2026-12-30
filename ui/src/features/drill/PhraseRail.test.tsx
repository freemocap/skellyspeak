// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createWordCards, wordCard } from '../../../tests/fixtures/word-cards'
import { I18nProvider } from '../../components/localization/i18n'
import type { DrillItemView } from '../../generated/contracts'
import { PhraseRail } from './PhraseRail'

vi.mock('../../platform/ipc/tauri', () => ({ languageFor: (id: string) => ({ languageTag: id, direction: id === 'arabic' ? 'rtl' : 'ltr', romanization: null }) }))
const item = (id: string, language: string, text: string): DrillItemView => ({ id, text, language, variety: `${language}-here`, source: { kind: 'own' }, explanation: 'english', explanationVariety: 'english-us', createdAt: '2026-12-30T09:00:00.000Z', attemptCount: 0, bestMatchRatio: null, lastAttemptAt: null, attempts: [] })

it('chooses a phrase wherever it is pressed, and gives a pointer that rests on a word its card', async () => {
  vi.useFakeTimers()
  try {
    const { Around, asked } = createWordCards(), onSelect = vi.fn()
    render(<I18nProvider locale="english"><Around><PhraseRail directionOf={({ language }) => language === 'arabic' ? 'rtl' : 'ltr'} items={[item('one', 'spanish', 'Tengo poco tiempo.'), item('two', 'arabic', 'كِتابي هون.')]} selectedId="one" busy={false} locked={false}
      onSelect={onSelect} onDelete={async () => {}} onAddPhrases={() => {}}>{null}</PhraseRail></Around></I18nProvider>)
    expect([...document.querySelectorAll('.drill-item-text')].map(text => text.getAttribute('dir'))).toEqual(['ltr', 'rtl'])
    const word = screen.getByText('هون')
    fireEvent.pointerEnter(word, { pointerType: 'mouse' }); await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(wordCard()).toHaveTextContent('sense of هون')
    expect(asked).toEqual(['word_gloss كِتابي هون.'])
    fireEvent.pointerDown(word); fireEvent.click(word)
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('two')
    expect(wordCard()).toBeNull()
  } finally { vi.useRealTimers() }
})
