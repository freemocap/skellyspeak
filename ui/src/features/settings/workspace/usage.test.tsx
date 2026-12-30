// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import type { StorageReport, TurnTiming } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { MemoryUse } from './MemoryUse'
import { ResponseTimes } from './ResponseTimes'
import { StorageUse } from './StorageUse'

const api = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../../../platform/ipc/tauri', () => api)

const share = (kind: StorageReport['shares'][number]['kind'], bytes: number, limitBytes: number | null = null) => ({ kind, bytes, items: 1, renewable: false, limitBytes })
const report = (updateCopiesBytes = 20_000_000): StorageReport => ({
  bytes: 100_000_000, logBytes: 0, practiceAudioBytes: 5_000_000, updateCopiesBytes, syncBytes: 0,
  shares: [share('talks', 9_960_000), share('recordings', 30_000_000, 268_000_000), share('speech', 60_000_000, 268_000_000), share('settings', 40_000), share('free', 0)],
})
const timing = (turnId: string, answer: number | null): TurnTiming => ({ turnId, conversationId: 'c', atMs: 0, understoodAfterMs: null, sentAfterMs: null, saved: 5, firstRequest: 20, firstWords: answer, answered: answer, speechRequest: answer, firstSound: answer === null ? null : answer + 1000,
  recordedAfterMs: null, handedOver: null, handedOverBytes: null, received: null, voiceAsked: null, soundHandedOver: null, soundHandedOverBytes: null, playing: null })
const show = (part: React.ReactNode) => render(<I18nProvider locale="english">{part}</I18nProvider>)
const open = () => { document.querySelector('details')!.open = true }
const rows = () => screen.getAllByRole('row').map(row => row.textContent)

beforeEach(() => { vi.resetAllMocks(); api.invoke.mockImplementation(async (command: string) => command === 'get_storage_report' ? report() : undefined) })

it('measures only when it is opened, and says for every part how much of the disk it has, the largest first', async () => {
  show(<StorageUse />)
  expect(api.invoke).not.toHaveBeenCalled()
  open()
  // Everything on the disk: the save, what Practice keeps, and the copies.
  expect(await screen.findByText('125 MB')).toBeInTheDocument()
  expect(rows()).toEqual(['Spoken replies60 MB', 'Your recordings30 MB', expect.stringMatching(/^Copies from before updates.*20 MB$/), 'Conversations10 MB', 'Practice recordings5 MB', 'Settings0.04 MB'])
})

it('deletes the copies of older saves only after a second press, and measures again', async () => {
  show(<StorageUse />)
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(screen.getByText('This cannot be undone.')).toBeInTheDocument()
  expect(api.invoke).toHaveBeenCalledTimes(1)
  api.invoke.mockImplementation(async (command: string) => command === 'get_storage_report' ? report(0) : undefined)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(await screen.findByText('105 MB')).toBeInTheDocument()
  expect(api.invoke.mock.calls.map(([command]) => command)).toEqual(['get_storage_report', 'delete_update_copies', 'get_storage_report'])
  expect(screen.queryByText('Copies from before updates')).not.toBeInTheDocument()
})

it('keeps a whole number of megabytes at most, and sends nothing else', async () => {
  show(<StorageUse />)
  open()
  const field = await screen.findByLabelText('Keep up to')
  expect(field).toHaveValue(268)
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
  fireEvent.change(field, { target: { value: '0.5' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Megabytes: 0 to 100,000')
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
  fireEvent.change(field, { target: { value: '100' } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  await waitFor(() => expect(api.invoke).toHaveBeenCalledWith('save_inference_cache_settings', { capacityBytes: 100_000_000 }))
})

it('says what went wrong and measures again', async () => {
  api.invoke.mockRejectedValueOnce(new Error('The save is busy.'))
  show(<StorageUse />)
  open()
  expect(await screen.findByRole('alert')).toHaveTextContent('The save is busy.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('125 MB')).toBeInTheDocument()
})

it('adds up what the interface holds in memory by where it belongs', async () => {
  const undo = [countsFor('globe cells', () => 19_000_000), countsFor('map pages', () => 12_000_000), countsFor('sounds', () => 9_900_000), countsFor('nobody knows', () => 1_000_000)]
  show(<MemoryUse />)
  open()
  expect(await screen.findByText('42 MB')).toBeInTheDocument()
  expect(rows()).toEqual(['Globe and map31 MB', 'Sounds9.9 MB', 'Other1 MB'])
  undo.forEach(back => back())
})

it('shows what the last messages waited for, the newest first, and the median over them', async () => {
  api.invoke.mockResolvedValue([timing('a', 1000), timing('b', 3000), timing('c', null)])
  show(<ResponseTimes />)
  open()
  const table = await screen.findByRole('table')
  expect(screen.getByText('2 sec')).toBeInTheDocument()
  const cells = within(table).getAllByRole('row').map(row => within(row).queryAllByRole('cell').map(cell => cell.textContent))
  expect(cells).toEqual([[], ['–', '2.0', '3.0'], ['–', '–', '–'], ['–', '3.0', '4.0'], ['–', '1.0', '2.0']])
})

it('says so when nothing has been sent yet', async () => {
  api.invoke.mockResolvedValue([])
  show(<ResponseTimes />)
  open()
  expect(await screen.findByText('No messages since the app started')).toBeInTheDocument()
})
