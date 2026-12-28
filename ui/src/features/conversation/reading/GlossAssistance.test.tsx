// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GlossAssistance } from './GlossAssistance'

type Assistant = Parameters<typeof GlossAssistance>[0]['assistant']
/** An answer about "Hola mundo" with a meaning for the first word, or for none. */
const answer = (message: string, known: boolean, more: Partial<Assistant> = {}): Assistant => ({
  glossState: 'succeeded', glossOperationId: `graph:${message}`, glossError: null,
  savedGloss: { sourceMessageId: message, targetLanguageId: 'spanish', explanationLanguageId: 'english', formatVersion: 'f', templateVersion: 't', boundaryPolicy: 'b', operationId: 'o', attemptId: 'a', coverage: 'partial',
    segments: known ? [{ start: 0, end: 4, kind: 'gloss', gloss: 'hello' }, { start: 5, end: 10, kind: 'unresolved' }] : [{ start: 0, end: 10, kind: 'unresolved' }] } as Assistant['savedGloss'],
  ...more,
})
const button = () => screen.queryByRole('button', { name: 'Retry word meanings' })
const Assistance = (props: Omit<Parameters<typeof GlossAssistance>[0], 'text'>) => <GlossAssistance text="Hola mundo" {...props} />

it('asks once more by itself where not a single meaning came back, and then leaves it to the learner', async () => {
  const again = vi.fn(async () => {})
  const view = render(<Assistance assistant={answer('none', false)} onRetryGloss={again} />)
  await act(async () => {})
  expect(again).toHaveBeenCalledExactlyOnceWith('graph:none')
  // The second answer has none either: nobody is asked a third time without being told to.
  view.rerender(<Assistance assistant={answer('none', false, { glossOperationId: 'graph:second' })} onRetryGloss={again} />)
  await act(async () => {})
  expect(again).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('Word meanings')).toHaveTextContent("Couldn't load the word meaningsRetry")
  fireEvent.click(button()!)
  await act(async () => {})
  expect(again).toHaveBeenLastCalledWith('graph:second')
})

it('leaves an answer with some of the meanings alone until somebody asks', async () => {
  const again = vi.fn(async () => {})
  render(<Assistance assistant={answer('some', true)} onRetryGloss={again} />)
  await act(async () => {})
  expect(again).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Word meanings')).toHaveTextContent('Some word meanings are missingRetry')
})

it('says why asking again was refused, until there is a newer answer', async () => {
  const again = vi.fn(async () => { throw new Error('Could not reach the AI server.') })
  const view = render(<Assistance assistant={answer('refused', true)} onRetryGloss={again} />)
  fireEvent.click(button()!)
  await act(async () => {})
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load the word meaningsCan't reach the AI service")
  expect(button()).toBeEnabled()
  view.rerender(<Assistance assistant={answer('refused', true, { glossOperationId: 'graph:newer', glossState: 'running' })} onRetryGloss={again} />)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(button()).toBeNull()
  expect(screen.getByText('Finishing word meanings…')).toBeInTheDocument()
})

it('is silent where nothing is missing that has a meaning', () => {
  const whole = answer('whole', true)
  const { container, rerender } = render(<Assistance assistant={{ ...whole, savedGloss: { ...whole.savedGloss!, coverage: 'complete' } }} onRetryGloss={vi.fn()} />)
  expect(container).toBeEmptyDOMElement()
  // Nobody can say what a number means, however often they are asked.
  rerender(<GlossAssistance text="Hola 10 🙂" assistant={whole} onRetryGloss={vi.fn()} />)
  expect(container).toBeEmptyDOMElement()
})
