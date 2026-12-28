import { ErrorNotice } from '../feedback/ErrorNotice'
import { useI18n } from '../localization/i18n'
import { useState } from 'react'
import { invoke } from '../../platform/ipc/tauri'
import { nativeError } from '../../platform/ipc/workspace'

/// Copies the local database, SQLite sidecars and editable configuration into a folder in Downloads and says where it went.
/// Offered wherever the learner might lose their data: beside Factory Reset in
/// Settings, and on the screen shown when the workspace cannot be opened.
export function SaveDataCopy() {
  const tr = useI18n()
  const [saving, setSaving] = useState(false)
  const [savedTo, setSavedTo] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const save = async () => {
    if (saving) return
    setSaving(true); setFailure(null)
    try { setSavedTo(await invoke<string>('export_workspace')) }
    catch (reason) { setFailure(nativeError(reason)) }
    finally { setSaving(false) }
  }
  return <div className="save-data-copy">
    <button type="button" className="btn" disabled={saving}
      onClick={() => { void save() }}>
      {saving ? tr("Saving…") : tr("Save a copy of my data")}
    </button>
    <p>{tr("Saves everything to Downloads.")}</p>
    {savedTo && <p role="status">{tr("Saved to ")}{savedTo}</p>}
    {failure && <ErrorNotice as="p" error={failure}>{failure}</ErrorNotice>}
  </div>
}
