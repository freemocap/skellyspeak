// @vitest-environment jsdom
import { act, fireEvent, render, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createWordCards, wordCard } from '../../../tests/fixtures/word-cards'
import { I18nProvider } from '../../components/localization/i18n'
import { AttemptRows } from './AttemptRows'
import type { DrillAttemptView } from '../../generated/contracts'

vi.mock('../../platform/ipc/tauri', () => ({ languageFor: () => ({ languageTag: 'es', direction: 'ltr', romanization: null }) }))
const attempt = (sequence: number): DrillAttemptView => ({
  id: `attempt-${sequence}`, sequence: BigInt(sequence), transcript: 'quisiera un gafé por', audioBytes: 12n, audioPrunedAt: null,
  transcriptionAttemptId: `recording-${sequence}`, countedAsPractice: false, createdAt: '2026-09-22T12:00:00.000Z',
  comparison: {
    policy: 'drill-comparison-v2', target: 'Quisiera un café.', transcript: 'quisiera un gafé por',
    normalizations: ['lowercase', 'strip_unicode_marks', 'strip_punctuation'], normalizedTarget: 'quisiera un cafe', normalizedTranscript: 'quisiera un gafe por',
    edits: 1n, referenceGraphemes: 16n, characterErrorRate: 0.0625, matchRatio: 0.9375, scriptNote: 'matches',
    words: [
      { kind: 'same', target: 'quisiera', transcript: 'quisiera', similarity: null },
      { kind: 'same', target: 'un', transcript: 'un', similarity: null },
      { kind: 'substituted', target: 'cafe', transcript: 'gafe', similarity: 0.75 },
      // A word the learner added is keyed to no target word, so it has no column.
      { kind: 'extra', target: null, transcript: 'por', similarity: null },
    ],
  },
} as unknown as DrillAttemptView)

const rows = () => Array.from(document.querySelectorAll<HTMLElement>('.drill-word-row'))
const renderRows = (props: Partial<Parameters<typeof AttemptRows>[0]> = {}) => render(
  <I18nProvider locale="english">
    <AttemptRows attempts={[attempt(3), attempt(2), attempt(1)]} {...props} />
  </I18nProvider>)

it('draws one cell per target word, newest take first, and gives each cell its word', () => {
  renderRows({ selectedId: 'attempt-3' })
  const drawn = rows()
  expect(drawn.map(row => row.getAttribute('aria-label'))).toEqual(['Attempt 3', 'Attempt 2', 'Attempt 1'])
  expect(drawn[0]).toHaveAttribute('aria-pressed', 'true')
  const cells = drawn[0].querySelectorAll<HTMLElement>('.drill-word-cell')
  // They are the words of the card, and not what was compared.
  expect([...cells].map(cell => [cell.textContent, cell.dataset.outcome])).toEqual([['Quisiera', 'same'], ['un', 'same'], ['café', 'substituted']])
  // The columns divide the width with no minimum, so the row cannot overflow.
  expect(drawn[0].querySelector<HTMLElement>('.drill-word-row-cells')?.style.gridTemplateColumns)
    .toBe('repeat(3, minmax(0px, 1fr))')
})

it('marks the take that just arrived, and the rows it displaced, while it moves', () => {
  vi.useFakeTimers()
  try {
    const onArrivalEnd = vi.fn()
    renderRows({ arrivedId: 'attempt-3', onArrivalEnd })
    expect(document.querySelector('.drill-word-grid')).toHaveAttribute('data-arriving')
    const drawn = rows()
    expect(drawn[0]).toHaveAttribute('data-arrival')
    expect(drawn[0].parentElement).toHaveClass('drill-take-arrival')
    expect(drawn[1]).not.toHaveAttribute('data-arrival')
    // The mark clears on its own, so the next arrival moves the rows again.
    expect(onArrivalEnd).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(400) })
    expect(onArrivalEnd).toHaveBeenCalled()
  } finally { vi.useRealTimers() }
})

it('marks nothing when no take has just arrived', () => {
  renderRows()
  expect(document.querySelector('.drill-word-grid')).not.toHaveAttribute('data-arriving')
  expect(rows()[0]).not.toHaveAttribute('data-arrival')
})

it('draws nothing at all for a phrase with no takes', () => {
  const { container } = render(<I18nProvider locale="english"><AttemptRows attempts={[]} /></I18nProvider>)
  expect(container).toBeEmptyDOMElement()
})


it('gives a pointer that rests on a word its card with what was heard instead, and a press opens the row', async () => {
  vi.useFakeTimers()
  try {
    const { Around } = createWordCards(), onSelect = vi.fn()
    render(<I18nProvider locale="english"><Around><AttemptRows attempts={[attempt(2), attempt(1)]} onSelect={onSelect} /></Around></I18nProvider>)
    const word = within(rows()[1]).getByText('café')
    fireEvent.pointerEnter(word, { pointerType: 'mouse' }); await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(wordCard()).toHaveTextContent('sense of café')
    expect(wordCard()!.querySelector('.drill-word-heard')).toHaveTextContent('Uncertaingafé')
    expect(wordCard()!.querySelector('.drill-word-heard')).toHaveAttribute('data-outcome', 'substituted')
    fireEvent.pointerDown(word); fireEvent.click(word)
    expect(wordCard()).toBeNull()
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('attempt-1')
  } finally { vi.useRealTimers() }
})

it('expands the selected take in its original position with accessible controls', () => {
  const onSelect = vi.fn()
  const renderDetails = (take: DrillAttemptView) => <section aria-label={`Details ${take.sequence}`}>Details</section>
  const view = renderRows({ renderDetails, onSelect })
  expect(within(rows()[0].parentElement!).getByRole('region', { name: 'Details 3' })).toBeVisible()
  fireEvent.click(rows()[1])
  expect(onSelect).toHaveBeenCalledWith('attempt-2')
  view.rerender(<I18nProvider locale="english"><AttemptRows attempts={[attempt(3), attempt(2), attempt(1)]}
    selectedId="attempt-2" renderDetails={renderDetails} onSelect={onSelect} /></I18nProvider>)
  expect(rows().map(row => row.getAttribute('aria-label'))).toEqual(['Attempt 3', 'Attempt 2', 'Attempt 1'])
  expect(rows()[0]).toHaveAttribute('aria-expanded', 'false')
  expect(rows()[1]).toHaveAttribute('aria-expanded', 'true')
  expect(within(rows()[1].parentElement!).getByRole('region', { name: 'Details 2' })).toBeVisible()
  expect(document.getElementById(rows()[1].getAttribute('aria-controls')!)).toHaveTextContent('Details')
  expect(view.queryByRole('region', { name: 'Details 3' })).toBeNull()
})

it('uses the result color for exact, unmatched, partial and unscored attempts', () => {
  const cases = [
    { ratio: 1, accepted: true, result: 'matched' },
    { ratio: 0, accepted: true, result: 'unmatched' },
    { ratio: 0.7, accepted: true, result: 'uncertain' },
    { ratio: null, accepted: true, result: 'uncertain' },
    { ratio: 1, accepted: false, result: 'uncertain' },
  ]
  for (const { ratio, accepted, result } of cases) {
    const take = attempt(1)
    take.comparison.matchRatio = ratio
    take.comparison.reliability = { ...take.comparison.reliability, accepted } as NonNullable<typeof take.comparison.reliability>
    const view = renderRows({ attempts: [take], renderDetails: () => <p>Details</p> })
    expect(view.container.querySelector('.drill-history-entry[data-expanded]')).toHaveAttribute('data-result', result)
    view.unmount()
  }
})

it('ends a take that counted as practice with a + biceps mark, and only that take', () => {
  renderRows({ attempts: [{ ...attempt(2), countedAsPractice: true }, attempt(1)] })
  const [counted, other] = rows()
  expect(within(counted).getByRole('img', { name: 'Counted as practice' })).toHaveTextContent('+')
  expect(within(other).queryByRole('img', { name: 'Counted as practice' })).toBeNull()
})
