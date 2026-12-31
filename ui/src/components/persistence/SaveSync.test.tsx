// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DriveConnectResult, FileSavePreview, SavedToFile, SyncStatus } from '../../generated/contracts'
import { I18nProvider } from '../localization/i18n'
import { SaveSync } from './SaveSync'

const backend = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../../platform/ipc/tauri', () => ({
  invoke: backend.invoke,
}))

const offStatus: SyncStatus = {
  enabled: false, account: null, sharedId: 'save-1', lastSyncMs: null, lastError: null, needsUpdate: false, devices: [],
}
const onStatus: SyncStatus = {
  enabled: true, account: 'learner@example.com', sharedId: 'save-1', lastSyncMs: 1_798_500_000_000, lastError: null, needsUpdate: false,
  devices: [{ device: 'dev-1', kind: 'windows', lastSeenMs: 1_798_500_000_000 }],
}
const preview: FileSavePreview = {
  token: 'tok-1',
  from: {
    device: 'dev-phone', kind: 'android', part: 'everything', saveName: 'Phone run', madeMs: 1_798_500_000_000,
    summary: { villages: 3, talks: 12, coins: 140, languages: ['spanish'], currentVillage: 'Oaxaca' },
  },
}

beforeEach(() => { backend.invoke.mockReset() })
afterEach(() => { cleanup() })

it('saves to a file and joins or separates an added save file', async () => {
  const exported: SavedToFile = { path: 'C:/Downloads/SkellySpeak 2026-12-29.skelly', fileName: 'SkellySpeak 2026-12-29.skelly', bytes: 1400 }
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'get_sync_status') return offStatus
    if (cmd === 'save_to_file') return exported
    if (cmd === 'look_into_file') return preview
    if (cmd === 'add_save_from_file') return { rows: 10, talks: 2, towns: 1, tookMs: 5 }
    throw new Error(`unexpected ${cmd}`)
  })
  const onJoined = vi.fn()
  render(<I18nProvider locale="english"><SaveSync activeSaveId="save-1" onJoined={onJoined} /></I18nProvider>)

  fireEvent.click(await screen.findByRole('button', { name: 'Save to a file' }))
  expect(await screen.findByText(/SkellySpeak 2026-12-29\.skelly/)).toBeInTheDocument()

  const input = screen.getByLabelText('Add from a file') as HTMLInputElement
  const fakeFile = new File([new Uint8Array([31, 139, 8, 0])], 'phone.skelly', { type: 'application/gzip' })
  Object.defineProperty(fakeFile, 'arrayBuffer', { value: async () => new Uint8Array([31, 139, 8, 0]).buffer })
  fireEvent.change(input, { target: { files: [fakeFile] } })

  expect(await screen.findByText('Phone run')).toBeInTheDocument()
  expect(screen.getByText('3 villages')).toBeInTheDocument()
  expect(screen.getByText('12 talks')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Join both saves' }))
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('add_save_from_file', { token: 'tok-1', mode: 'join' }))
  expect(onJoined).toHaveBeenCalledOnce()
})

it('shows errors for refused or newer-format files', async () => {
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'get_sync_status') return offStatus
    if (cmd === 'look_into_file') throw { code: 'validation', message: 'Update SkellySpeak on this device to open this save.' }
    throw new Error(`unexpected ${cmd}`)
  })
  render(<I18nProvider locale="english"><SaveSync activeSaveId="save-1" onJoined={vi.fn()} /></I18nProvider>)

  const input = await screen.findByLabelText('Add from a file') as HTMLInputElement
  const fakeFile = new File([new Uint8Array([1, 2])], 'future.skelly')
  Object.defineProperty(fakeFile, 'arrayBuffer', { value: async () => new Uint8Array([1, 2]).buffer })
  fireEvent.change(input, { target: { files: [fakeFile] } })

  expect(await screen.findByText('Update SkellySpeak on this device to open this save.')).toBeInTheDocument()
})

it('connects Google Drive, automatically links a single found save, and switches off', async () => {
  const found: DriveConnectResult = {
    account: 'learner@example.com',
    remoteSaves: [{
      sharedId: 'remote-save-1', saveName: 'PC Save', device: 'dev-pc', kind: 'windows', madeMs: 1_798_500_000_000,
      summary: { villages: 4, talks: 20, coins: 300, languages: ['spanish'], currentVillage: 'Oaxaca' },
    }],
  }
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'get_sync_status') return offStatus
    if (cmd === 'connect_google_drive') return found
    if (cmd === 'enable_drive_sync') return onStatus
    if (cmd === 'disable_drive_sync') return offStatus
    throw new Error(`unexpected ${cmd}`)
  })
  const onJoined = vi.fn()
  render(<I18nProvider locale="english"><SaveSync activeSaveId="save-1" onJoined={onJoined} /></I18nProvider>)

  fireEvent.click(await screen.findByRole('button', { name: 'Sync with Google Drive' }))
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('enable_drive_sync', {
    sharedId: 'remote-save-1', mode: 'join', saveName: 'PC Save',
  }))
  expect(await screen.findByText('learner@example.com')).toBeInTheDocument()
  expect(onJoined).toHaveBeenCalledOnce()

  fireEvent.click(screen.getByRole('button', { name: 'Switch off' }))
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('disable_drive_sync', { deleteRemote: false }))
})

it('lists all remote saves when Google Drive has more than one', async () => {
  const found: DriveConnectResult = {
    account: 'learner@example.com',
    remoteSaves: [
      {
        sharedId: 'remote-save-1', saveName: 'PC Save', device: 'dev-pc', kind: 'windows', madeMs: 1_798_500_000_000,
        summary: { villages: 4, talks: 20, coins: 300, languages: ['spanish'], currentVillage: 'Oaxaca' },
      },
      {
        sharedId: 'remote-save-2', saveName: 'Travel Save', device: 'dev-phone', kind: 'android', madeMs: 1_798_400_000_000,
        summary: { villages: 2, talks: 5, coins: 80, languages: ['french'], currentVillage: 'Lyon' },
      },
    ],
  }
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'get_sync_status') return offStatus
    if (cmd === 'connect_google_drive') return found
    if (cmd === 'enable_drive_sync') return onStatus
    throw new Error(`unexpected ${cmd}`)
  })
  render(<I18nProvider locale="english"><SaveSync activeSaveId="save-1" onJoined={vi.fn()} /></I18nProvider>)

  fireEvent.click(await screen.findByRole('button', { name: 'Sync with Google Drive' }))
  expect(await screen.findByText('PC Save')).toBeInTheDocument()
  expect(screen.getByText('Travel Save')).toBeInTheDocument()

  const joinButtons = screen.getAllByRole('button', { name: 'Join both saves' })
  fireEvent.click(joinButtons[1])
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('enable_drive_sync', {
    sharedId: 'remote-save-2', mode: 'join', saveName: 'Travel Save',
  }))
})
