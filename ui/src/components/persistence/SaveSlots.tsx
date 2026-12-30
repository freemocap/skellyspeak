import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { languageLabel } from '../../domain/language/language-label'
import type { SaveList, SaveSlot } from '../../generated/contracts'
import { createSave, deleteSave, listSaves, reloadForSave, renameSave, switchSave } from '../../platform/ipc/saves'
import { languageFor } from '../../platform/ipc/tauri'
import { nativeError } from '../../platform/ipc/workspace'
import { ErrorNotice } from '../feedback/ErrorNotice'
import { useI18n } from '../localization/i18n'
import { SaveSync } from './SaveSync'

/** Lists unlimited local save profiles and lets the player load, create, rename,
 * or delete saves. App login, models, and display settings remain shared. */
export function SaveSlots({ variant = 'panel', onSwitched = reloadForSave }: {
  variant?: 'world' | 'panel'
  onSwitched?: () => void
}) {
  const tr = useI18n()
  const [list, setList] = useState<SaveList | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const buttonClass = variant === 'world' ? 'world-button' : 'btn'
  const primaryClass = variant === 'world' ? 'world-button primary' : 'btn primary'
  const dangerClass = variant === 'world' ? 'world-button save-danger' : 'btn danger'

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setList(await listSaves())
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy('create')
    setError(null)
    try {
      await createSave(newName)
      setNewName('')
      onSwitched()
    } catch (reason) {
      setError(nativeError(reason))
      setBusy(null)
    }
  }

  const handleLoad = async (save: SaveSlot) => {
    if (busy || save.active || save.unreadable) return
    setBusy(`load:${save.id}`)
    setError(null)
    try {
      await switchSave(save.id)
      onSwitched()
    } catch (reason) {
      setError(nativeError(reason))
      setBusy(null)
    }
  }

  const startRename = (save: SaveSlot) => {
    setEditingId(save.id)
    setEditName(save.name)
    setConfirmDeleteId(null)
    setError(null)
  }

  const handleRename = async (event: FormEvent, saveId: string) => {
    event.preventDefault()
    if (busy) return
    setBusy(`rename:${saveId}`)
    setError(null)
    try {
      const updated = await renameSave(saveId, editName)
      setList(updated)
      setEditingId(null)
    } catch (reason) {
      setError(nativeError(reason))
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async (save: SaveSlot) => {
    if (busy) return
    setBusy(`delete:${save.id}`)
    setError(null)
    try {
      const updated = await deleteSave(save.id)
      setConfirmDeleteId(null)
      if (save.active) {
        onSwitched()
      } else {
        setList(updated)
        setBusy(null)
      }
    } catch (reason) {
      setError(nativeError(reason))
      setBusy(null)
    }
  }

  const formatLanguages = (ids: readonly string[]) => ids
    .slice(0, 3)
    .map(id => {
      const info = languageFor(id)
      return info ? languageLabel(info, tr.locale) : id
    })
    .join(', ')

  const formatPlayed = (iso: string) => {
    const parsed = new Date(iso)
    return Number.isNaN(parsed.getTime())
      ? ''
      : tr('Played {date}', { date: tr.date(parsed, { dateStyle: 'medium' }) })
  }

  const canDelete = (list?.saves.length ?? 0) > 1

  return <div className={`save-slots save-slots-${variant}`}>
    <p className={variant === 'world' ? 'world-note' : 'save-slots-note'}>
      {tr('Each save keeps its own world and progress.')}
    </p>

    <form className="save-create-form" onSubmit={event => void handleCreate(event)}>
      <label className="sr-only" htmlFor={`new-save-name-${variant}`}>{tr('Save name')}</label>
      <input
        id={`new-save-name-${variant}`}
        className="field save-name-input"
        type="text"
        maxLength={60}
        placeholder={tr('Save name')}
        value={newName}
        disabled={busy !== null}
        onChange={event => setNewName(event.target.value)}
      />
      <button type="submit" className={primaryClass} disabled={busy !== null}>
        {busy === 'create' ? tr('Creating…') : tr('New save')}
      </button>
    </form>

    {error && <ErrorNotice as="p" error={error}>{error}</ErrorNotice>}

    {loading && !list && <p role="status" className="save-slots-status">{tr('Loading…')}</p>}

    {!loading && !list && error && (
      <button type="button" className={buttonClass} onClick={() => void load()}>{tr('Retry')}</button>
    )}

    {list && (
      <ul className="save-slot-list">
        {list.saves.map(save => {
          const editing = editingId === save.id
          const confirmingDelete = confirmDeleteId === save.id
          const played = formatPlayed(save.lastPlayedAt)
          const langs = formatLanguages(save.languages)
          const villageText = save.unreadable
            ? tr('Unreadable save')
            : save.currentVillage
              ? save.currentVillage
              : save.villages > 0
                ? tr('{count} villages', { count: save.villages })
                : save.started
                  ? tr('World map')
                  : tr('New game')

          return <li key={save.id} className="save-slot-row" data-active={save.active ? '' : undefined}>
            {editing ? (
              <form className="save-rename-form" onSubmit={event => void handleRename(event, save.id)}>
                <label className="sr-only" htmlFor={`rename-save-${save.id}`}>{tr('Save name')}</label>
                <input
                  id={`rename-save-${save.id}`}
                  className="field save-name-input"
                  type="text"
                  maxLength={60}
                  autoFocus
                  value={editName}
                  disabled={busy !== null}
                  onChange={event => setEditName(event.target.value)}
                />
                <button type="submit" className={primaryClass} disabled={busy !== null || !editName.trim()}>
                  {tr('Save')}
                </button>
                <button type="button" className={buttonClass} disabled={busy !== null} onClick={() => setEditingId(null)}>
                  {tr('Cancel')}
                </button>
              </form>
            ) : (
              <>
                <div className="save-slot-info">
                  <div className="save-slot-title">
                    <strong>{save.name}</strong>
                    {save.active && <span className="save-active-badge">{tr('Active')}</span>}
                  </div>
                  <div className="save-slot-meta">
                    <span>{villageText}</span>
                    {!save.unreadable && save.started && save.coins > 0 && (
                      <span>{tr.number(save.coins)} {tr('Coins')}</span>
                    )}
                    {langs && <span>{langs}</span>}
                    {played && <span>{played}</span>}
                  </div>
                </div>
                <div className="save-slot-actions">
                  {!save.active && !save.unreadable && (
                    <button
                      type="button"
                      className={primaryClass}
                      disabled={busy !== null}
                      onClick={() => void handleLoad(save)}
                    >
                      {busy === `load:${save.id}` ? tr('Switching…') : tr('Load')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy !== null}
                    onClick={() => startRename(save)}
                  >
                    {tr('Rename')}
                  </button>
                  {canDelete && (
                    confirmingDelete ? (
                      <>
                        <button
                          type="button"
                          className={dangerClass}
                          disabled={busy !== null}
                          onClick={() => void handleDelete(save)}
                        >
                          {busy === `delete:${save.id}` ? tr('Deleting…') : tr('Confirm delete')}
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={busy !== null}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          {tr('Cancel')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy !== null}
                        onClick={() => { setConfirmDeleteId(save.id); setEditingId(null) }}
                      >
                        {tr('Delete')}
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </li>
        })}
      </ul>
    )}

    <SaveSync variant={variant} activeSaveId={list?.activeId ?? null} onJoined={onSwitched} />
  </div>
}
