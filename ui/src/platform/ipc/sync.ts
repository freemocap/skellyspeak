import type {
  DriveConnectResult,
  FileSavePreview,
  Joined,
  SavedToFile,
  SyncStatus,
} from '../../generated/contracts'
import { invoke, isTauri } from './tauri'

export async function onSaveJoined(handler: () => void): Promise<() => void> {
  if (!isTauri) return () => {}
  const { listen } = await import('@tauri-apps/api/event')
  return listen('save-joined', () => handler())
}

export async function saveToFile(saveId?: string | null): Promise<SavedToFile> {
  return invoke<SavedToFile>('save_to_file', { saveId: saveId ?? null })
}

export async function lookIntoFile(bytesBase64: string): Promise<FileSavePreview> {
  return invoke<FileSavePreview>('look_into_file', { bytesBase64 })
}

export async function addSaveFromFile(token: string, mode: 'join' | 'separate'): Promise<Joined> {
  return invoke<Joined>('add_save_from_file', { token, mode })
}

export async function getSyncStatus(): Promise<SyncStatus> {
  return invoke<SyncStatus>('get_sync_status')
}

export async function connectGoogleDrive(): Promise<DriveConnectResult> {
  return invoke<DriveConnectResult>('connect_google_drive')
}

export async function enableDriveSync(
  sharedId: string | null,
  mode: 'join' | 'separate' | 'fresh',
  saveName?: string | null,
): Promise<SyncStatus> {
  return invoke<SyncStatus>('enable_drive_sync', {
    sharedId,
    mode,
    saveName: saveName ?? null,
  })
}

export async function syncNow(): Promise<SyncStatus> {
  return invoke<SyncStatus>('sync_now')
}

export async function disableDriveSync(deleteRemote: boolean): Promise<SyncStatus> {
  return invoke<SyncStatus>('disable_drive_sync', { deleteRemote })
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}
