// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SaveList, SaveSlot } from '../../generated/contracts'
import { I18nProvider } from '../localization/i18n'
import { SaveSlots } from './SaveSlots'

const backend = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../../platform/ipc/tauri', () => ({
  invoke: backend.invoke,
  languageFor: (id: string) => id === 'spanish' ? { code: 'spanish', name: 'Spanish', endonym: 'Español', defaultVariety: 'spanish-mexico', varieties: [] } : null,
}))

const NOW = '2026-12-28T10:00:00.000Z'
const slot1: SaveSlot = {
  id: 'save-1', name: 'Main run', active: true, createdAt: NOW, lastPlayedAt: NOW,
  villages: 2, coins: 45, languages: ['spanish'], started: true, currentVillage: 'Oaxaca', unreadable: false,
}
const slot2: SaveSlot = {
  id: 'save-2', name: 'Fresh run', active: false, createdAt: NOW, lastPlayedAt: NOW,
  villages: 0, coins: 0, languages: [], started: false, currentVillage: null, unreadable: false,
}
const twoSaves: SaveList = { activeId: 'save-1', saves: [slot1, slot2] }

beforeEach(() => { backend.invoke.mockReset() })
afterEach(() => { cleanup() })

it('lists saves, loads another save, and notifies on switch', async () => {
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'list_saves') return twoSaves
    if (cmd === 'switch_save') return { ...slot2, active: true }
    throw new Error(`unexpected ${cmd}`)
  })
  const onSwitched = vi.fn()
  render(<I18nProvider locale="english"><SaveSlots variant="world" onSwitched={onSwitched} /></I18nProvider>)

  expect(await screen.findByText('Main run')).toBeInTheDocument()
  expect(screen.getByText('Active')).toBeInTheDocument()
  expect(screen.getByText('Oaxaca')).toBeInTheDocument()
  expect(screen.getByText('Fresh run')).toBeInTheDocument()
  expect(screen.getByText('New game')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Load' }))
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('switch_save', { saveId: 'save-2' }))
  expect(onSwitched).toHaveBeenCalledOnce()
})

it('creates a new save with a custom name', async () => {
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'list_saves') return twoSaves
    if (cmd === 'create_save') return { ...slot2, id: 'save-3', name: 'Arabic journey', active: true }
    throw new Error(`unexpected ${cmd}`)
  })
  const onSwitched = vi.fn()
  render(<I18nProvider locale="english"><SaveSlots onSwitched={onSwitched} /></I18nProvider>)

  await screen.findByText('Main run')
  fireEvent.change(screen.getByPlaceholderText('Save name'), { target: { value: 'Arabic run' } })
  fireEvent.click(screen.getByRole('button', { name: 'New save' }))

  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('create_save', { name: 'Arabic run' }))
  expect(onSwitched).toHaveBeenCalledOnce()
})

it('renames and deletes a non-active save with confirmation', async () => {
  const renamed: SaveList = { activeId: 'save-1', saves: [slot1, { ...slot2, name: 'Second' }] }
  const afterDelete: SaveList = { activeId: 'save-1', saves: [slot1] }
  backend.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'list_saves') return twoSaves
    if (cmd === 'rename_save') return renamed
    if (cmd === 'delete_save') return afterDelete
    throw new Error(`unexpected ${cmd}`)
  })
  const onSwitched = vi.fn()
  render(<I18nProvider locale="english"><SaveSlots onSwitched={onSwitched} /></I18nProvider>)

  await screen.findByText('Fresh run')
  fireEvent.click(screen.getAllByRole('button', { name: 'Rename' })[1])
  fireEvent.change(screen.getByDisplayValue('Fresh run'), { target: { value: 'Second' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Second')).toBeInTheDocument()

  fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1])
  fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith('delete_save', { saveId: 'save-2' }))
  await waitFor(() => expect(screen.queryByText('Second')).not.toBeInTheDocument())
  expect(onSwitched).not.toHaveBeenCalled()
  // Last remaining save cannot be deleted.
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
})
