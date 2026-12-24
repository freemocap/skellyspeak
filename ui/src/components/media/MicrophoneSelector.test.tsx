// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { MicrophoneSelector } from './MicrophoneSelector'
const list = vi.hoisted(() => vi.fn())
vi.mock('../../platform/audio/microphones', () => ({ listMicrophones: list }))
vi.mock('../../platform/diagnostics/faults', () => ({ reportFault: vi.fn(), noteFault: vi.fn() }))

beforeEach(() => { list.mockReset() })

it('knows a microphone again that came back with a number', async () => {
  const device = (id: string) => ({ id, label: id, isDefault: false, channels: 1, sampleRate: 48000, unavailable: null })
  list.mockResolvedValueOnce({ source: 'native', devices: [device('Microphone (2- Yeti X)'), device('Microphone (Webcam)')] })
  render(<MicrophoneSelector value="Microphone (Yeti X)" onChange={vi.fn()} />)
  await act(async () => {})
  expect(screen.getByRole('combobox', { name: 'Microphone' })).toHaveValue('Microphone (2- Yeti X)')
  expect(screen.queryByText(/not connected/)).not.toBeInTheDocument()
})

it('acknowledges refresh immediately, blocks repeats and unlocks after failure', async () => {
  list.mockResolvedValueOnce({ devices: [] })
  let fail!: (error: Error) => void
  list.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
  render(<MicrophoneSelector value={null} onChange={vi.fn()} />)
  const refresh = await screen.findByRole('button', { name: 'Refresh microphones' })
  await act(async () => {})
  fireEvent.click(refresh)
  expect(refresh).toBeDisabled()
  expect(refresh).toHaveAttribute('aria-busy', 'true')
  fireEvent.click(refresh)
  expect(list).toHaveBeenCalledTimes(2)
  await act(async () => fail(new Error('Microphone access denied')))
  expect(refresh).toBeEnabled()
  expect(screen.getByText('Microphone access denied')).toBeInTheDocument()
})
