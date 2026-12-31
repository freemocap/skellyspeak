import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import type {
  DriveConnectResult,
  FileSavePreview,
  SavedToFile,
  SyncStatus,
} from '../../generated/contracts'
import {
  addSaveFromFile,
  bytesToBase64,
  connectGoogleDrive,
  disableDriveSync,
  enableDriveSync,
  getSyncStatus,
  lookIntoFile,
  saveToFile,
  syncNow,
} from '../../platform/ipc/sync'
import { nativeError } from '../../platform/ipc/workspace'
import { ErrorNotice } from '../feedback/ErrorNotice'
import { useI18n } from '../localization/i18n'

/** File-based save export/join and opt-in encrypted Google Drive sync controls. */
export function SaveSync({ variant = 'panel', showFiles = true, activeSaveId, onJoined }: {
  variant?: 'world' | 'panel'
  showFiles?: boolean
  activeSaveId: string | null
  onJoined: () => void
}) {
  const tr = useI18n()
  const fileInput = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedFile, setSavedFile] = useState<SavedToFile | null>(null)
  const [filePreview, setFilePreview] = useState<FileSavePreview | null>(null)
  const [driveConnect, setDriveConnect] = useState<DriveConnectResult | null>(null)
  const [confirmDeleteDrive, setConfirmDeleteDrive] = useState(false)

  const buttonClass = variant === 'world' ? 'world-button' : 'btn'
  const primaryClass = variant === 'world' ? 'world-button primary' : 'btn primary'
  const dangerClass = variant === 'world' ? 'world-button save-danger' : 'btn danger'

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await getSyncStatus())
    } catch {
      // Sync status is optional in test stubs without sync commands.
    }
  }, [])

  useEffect(() => { void refreshStatus() }, [refreshStatus, activeSaveId])

  const handleSaveToFile = async () => {
    if (busy) return
    setBusy('export')
    setError(null)
    setSavedFile(null)
    try {
      setSavedFile(await saveToFile(activeSaveId))
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    setBusy('inspect')
    setError(null)
    setFilePreview(null)
    setSavedFile(null)
    try {
      const buffer = await file.arrayBuffer()
      const preview = await lookIntoFile(bytesToBase64(new Uint8Array(buffer)))
      setFilePreview(preview)
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleAddFile = async (mode: 'join' | 'separate') => {
    if (!filePreview || busy) return
    setBusy(`file:${mode}`)
    setError(null)
    try {
      await addSaveFromFile(filePreview.token, mode)
      setFilePreview(null)
      onJoined()
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleConnectDrive = async () => {
    if (busy) return
    setBusy('drive:connect')
    setError(null)
    setDriveConnect(null)
    try {
      const result = await connectGoogleDrive()
      if (result.remoteSaves.length === 0) {
        const updated = await enableDriveSync(null, 'fresh', null)
        setStatus(updated)
      } else if (result.remoteSaves.length === 1) {
        // One save in Drive: link and join automatically without an extra confirmation step.
        const remote = result.remoteSaves[0]
        const updated = await enableDriveSync(remote.sharedId, 'join', remote.saveName)
        setStatus(updated)
        onJoined()
      } else {
        setDriveConnect(result)
      }
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleChooseDriveSave = async (sharedId: string, saveName: string, mode: 'join' | 'separate') => {
    if (busy) return
    setBusy(`drive:${mode}`)
    setError(null)
    try {
      const updated = await enableDriveSync(sharedId, mode, saveName)
      setDriveConnect(null)
      setStatus(updated)
      onJoined()
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleSyncNow = async () => {
    if (busy) return
    setBusy('drive:sync')
    setError(null)
    try {
      setStatus(await syncNow())
    } catch (reason) {
      setError(nativeError(reason))
      void refreshStatus()
    } finally {
      setBusy(null)
    }
  }

  const handleDisableDrive = async (deleteRemote: boolean) => {
    if (busy) return
    setBusy('drive:disable')
    setError(null)
    try {
      const updated = await disableDriveSync(deleteRemote)
      setStatus(updated)
      setConfirmDeleteDrive(false)
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const formatTime = (ms: number | null) => {
    if (!ms) return ''
    return tr.date(new Date(ms), { dateStyle: 'medium', timeStyle: 'short' })
  }

  const displayError = error ?? status?.lastError ?? null

  return <div className="save-sync">
    {showFiles && (
      <div className="save-sync-row">
        <button
          type="button"
          className={buttonClass}
          disabled={busy !== null}
          onClick={() => void handleSaveToFile()}
        >
          {busy === 'export' ? tr('Saving…') : tr('Save to a file')}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={busy !== null}
          onClick={() => fileInput.current?.click()}
        >
          {busy === 'inspect' ? tr('Reading…') : tr('Add from a file')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".skelly,application/gzip"
          className="sr-only"
          aria-label={tr('Add from a file')}
          onChange={event => void handleFilePicked(event)}
        />
      </div>
    )}

    {savedFile && (
      <p role="status" className="save-slots-status">
        {savedFile.path
          ? tr('Saved to {path}', { path: savedFile.path })
          : tr('Saved {name}', { name: savedFile.fileName })}
      </p>
    )}

    {filePreview && (
      <div className="save-sync-card">
        <div className="save-slot-title">
          <strong>{filePreview.from.saveName}</strong>
        </div>
        <div className="save-slot-meta">
          <span>{tr('{count} villages', { count: filePreview.from.summary.villages })}</span>
          <span>{tr('{count} talks', { count: filePreview.from.summary.talks })}</span>
          <span>{tr.number(filePreview.from.summary.coins)} {tr('Coins')}</span>
        </div>
        <div className="save-slot-actions">
          <button
            type="button"
            className={primaryClass}
            disabled={busy !== null}
            onClick={() => void handleAddFile('join')}
          >
            {busy === 'file:join' ? tr('Joining…') : tr('Join both saves')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() => void handleAddFile('separate')}
          >
            {tr('Keep separate')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() => setFilePreview(null)}
          >
            {tr('Cancel')}
          </button>
        </div>
      </div>
    )}

    <div className="save-sync-drive">
      <div className="save-sync-row">
        <div className="save-slot-info">
          <strong>{tr('Sync with Google Drive')}</strong>
          {status?.enabled && status.account && (
            <span className="save-slot-meta">{status.account}</span>
          )}
          {status?.enabled && status.lastSyncMs && (
            <span className="save-slot-meta">
              {tr('Last synced {time}', { time: formatTime(status.lastSyncMs) })}
            </span>
          )}
        </div>
        <div className="save-slot-actions">
          {!status?.enabled ? (
            <button
              type="button"
              className={primaryClass}
              disabled={busy !== null}
              onClick={() => void handleConnectDrive()}
            >
              {busy === 'drive:connect' ? tr('Connecting…') : tr('Sync with Google Drive')}
            </button>
          ) : (
            <>
              <button
                type="button"
                className={buttonClass}
                disabled={busy !== null}
                onClick={() => void handleSyncNow()}
              >
                {busy === 'drive:sync' ? tr('Syncing…') : tr('Sync now')}
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={busy !== null}
                onClick={() => void handleDisableDrive(false)}
              >
                {tr('Switch off')}
              </button>
              {confirmDeleteDrive ? (
                <>
                  <button
                    type="button"
                    className={dangerClass}
                    disabled={busy !== null}
                    onClick={() => void handleDisableDrive(true)}
                  >
                    {tr('Delete copies in Drive')}
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy !== null}
                    onClick={() => setConfirmDeleteDrive(false)}
                  >
                    {tr('Cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy !== null}
                  onClick={() => setConfirmDeleteDrive(true)}
                >
                  {tr('Delete copies in Drive')}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {status?.enabled && status.devices.length > 0 && (
        <ul className="save-sync-devices">
          {status.devices.map(dev => (
            <li key={dev.device} className="save-slot-meta">
              <span>{dev.kind}</span>
              <span>{formatTime(dev.lastSeenMs)}</span>
            </li>
          ))}
        </ul>
      )}

      {driveConnect && driveConnect.remoteSaves.length > 0 && (
        <>
          {driveConnect.remoteSaves.map(remote => (
            <div key={remote.sharedId} className="save-sync-card">
              <div className="save-slot-title">
                <strong>{remote.saveName}</strong>
                <span className="save-slot-meta">{driveConnect.account}</span>
              </div>
              <div className="save-slot-meta">
                <span>{tr('{count} villages', { count: remote.summary.villages })}</span>
                <span>{tr('{count} talks', { count: remote.summary.talks })}</span>
                <span>{tr.number(remote.summary.coins)} {tr('Coins')}</span>
              </div>
              <div className="save-slot-actions">
                <button
                  type="button"
                  className={primaryClass}
                  disabled={busy !== null}
                  onClick={() => void handleChooseDriveSave(
                    remote.sharedId,
                    remote.saveName,
                    'join',
                  )}
                >
                  {busy === 'drive:join' ? tr('Joining…') : tr('Join both saves')}
                </button>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy !== null}
                  onClick={() => void handleChooseDriveSave(
                    remote.sharedId,
                    remote.saveName,
                    'separate',
                  )}
                >
                  {tr('Keep separate')}
                </button>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy !== null}
                  onClick={() => setDriveConnect(null)}
                >
                  {tr('Cancel')}
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>

    {displayError && (
      <div className="save-sync-row">
        <ErrorNotice as="p" error={displayError}>{displayError}</ErrorNotice>
        {status?.enabled && (
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() => void handleSyncNow()}
          >
            {tr('Retry')}
          </button>
        )}
      </div>
    )}
  </div>
}
