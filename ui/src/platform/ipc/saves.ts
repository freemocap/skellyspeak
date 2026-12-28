import type { SaveList, SaveSlot } from '../../generated/contracts'
import { invoke } from './tauri'

export async function listSaves(): Promise<SaveList> {
  return invoke<SaveList>('list_saves')
}

export async function createSave(name?: string): Promise<SaveSlot> {
  return invoke<SaveSlot>('create_save', { name: name?.trim() ? name.trim() : null })
}

export async function switchSave(saveId: string): Promise<SaveSlot> {
  return invoke<SaveSlot>('switch_save', { saveId })
}

export async function renameSave(saveId: string, name: string): Promise<SaveList> {
  return invoke<SaveList>('rename_save', { saveId, name })
}

export async function deleteSave(saveId: string): Promise<SaveList> {
  return invoke<SaveList>('delete_save', { saveId })
}

export function reloadForSave(): void {
  window.location.reload()
}
