// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { FaultBar } from './FaultBar'
import { useFaultStore } from '../../platform/diagnostics/faults'

vi.mock('../../components/feedback/ShareLogsButton', () => ({ ShareLogsButton: () => null }))
beforeEach(() => useFaultStore.setState({ faults: [{ id: 1, context: 'Microphone', message: 'ElevenLabs system_busy', diagnostics: { status: 429, message: 'Heavy traffic. Try again.' } }] }))

/** Opens one failure, as a press on its row does. */
const open = (name: RegExp) => { const row = screen.getByText(name).closest('details')!; row.open = true; fireEvent(row, new Event('toggle')) }

it('keeps a failure to one row, and opened it shows its diagnostics in a panel that can be resized', () => {
  render(<FaultBar />)
  expect(screen.getByText('Microphone: The AI service is busy').closest('summary')).toHaveTextContent('Microphone: The AI service is busy Wait a few seconds, then try again.')
  expect(screen.getByText('ElevenLabs system_busy')).not.toBeVisible()
  // There is nothing to resize while there is nothing to read.
  expect(screen.queryByRole('separator')).toBeNull()
  open(/The AI service is busy/)
  expect(screen.getByText('ElevenLabs system_busy')).toBeVisible()
  const handle = screen.getByRole('separator', { name: 'Resize panel' })
  const panel = handle.parentElement!
  fireEvent.keyDown(handle, { key: 'End' })
  expect(panel.style.height).toBe(`${window.innerHeight * 0.85}px`)
  expect(screen.getByText(/Heavy traffic/)).toBeVisible()
  fireEvent.keyDown(handle, { key: 'Home' })
  expect(panel.style.height).toBe('80px')
  act(() => useFaultStore.getState().publish({ id: 2, context: 'Speech', message: 'Another failure' }))
  expect(panel.style.height).toBe('80px')
  // The button for all of them is there as soon as there are several.
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss all' }))
  expect(screen.queryByRole('separator')).toBeNull()
})

it('shows a readable message as written and leaves machine output for whoever opens it', () => {
  useFaultStore.setState({ faults: [
    { id: 1, context: 'Saving settings', message: 'The settings file is read-only.' },
    { id: 2, context: 'Speech', message: 'speech_stream: schema_mismatch at $.items[0]' },
  ] })
  render(<FaultBar />)
  const rows = [...screen.getByRole('alert').querySelectorAll('summary')].map(row => row.textContent)
  expect(rows).toEqual([expect.stringContaining('The settings file is read-only.'), 'Speech: Unknown error See the technical details for the cause.'])
  expect(screen.getByText('speech_stream: schema_mismatch at $.items[0]')).not.toBeVisible()
  open(/Speech: Unknown error/)
  expect(screen.getByText('speech_stream: schema_mismatch at $.items[0]')).toBeVisible()
})

it('supports pointer dragging with capture, and ignores movement before a drag', () => {
  render(<FaultBar />)
  open(/The AI service is busy/)
  const handle = screen.getByRole('separator')
  const panel = handle.parentElement!
  let captured = false
  handle.setPointerCapture = () => { captured = true }
  handle.hasPointerCapture = () => captured
  handle.releasePointerCapture = () => { captured = false }
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 300 })
  expect(panel.style.height).toBe('')
  fireEvent.pointerDown(handle, { pointerId: 1, button: 0 })
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 300 })
  expect(panel.style.height).toBe('300px')
  fireEvent.pointerUp(handle, { pointerId: 1 })
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 400 })
  expect(panel.style.height).toBe('300px')
})
