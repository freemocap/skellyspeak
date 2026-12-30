import { useState } from 'react'
import { InfoTip } from '../../../components/controls/InfoTip'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { messageKey } from '../../../domain/localization'
import type { StorageKind, StorageReport } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { invoke } from '../../../platform/ipc/tauri'
import { megabytes, SizeTable, UsageFold } from './UsageFold'

/** What the core keeps apart in the save, and what it is for. */
const PARTS: Record<StorageKind, { name: string; tip?: string }> = {
  recordings: { name: messageKey('Your recordings') },
  speech: { name: messageKey('Spoken replies') },
  talks: { name: messageKey('Conversations') },
  aiRecords: { name: messageKey('AI records'), tip: messageKey('Each step: what was sent, what came back') },
  dictionary: { name: messageKey('Word meanings') },
  progress: { name: messageKey('Progress') },
  world: { name: messageKey('World') },
  settings: { name: messageKey('Settings') },
  indexes: { name: messageKey('Index'), tip: messageKey('Where everything is') },
  free: { name: messageKey('Free space'), tip: messageKey('New talks fill it again') },
  structure: { name: messageKey('File structure') },
}
const MB = 1_000_000, MOST = 100_000

const everything = ({ bytes, logBytes, practiceAudioBytes, updateCopiesBytes, syncBytes }: StorageReport) => bytes + logBytes + practiceAudioBytes + updateCopiesBytes + syncBytes

/** Where the room on the disk goes, to the last byte, and what can be made smaller. */
export function StorageUse() {
  const tr = useI18n()
  return <UsageFold name={tr('Storage')} read={() => invoke<StorageReport>('get_storage_report')} sum={report => megabytes(tr, everything(report))}>
    {(report, again) => <>
      <SizeTable rows={[
        ...report.shares.map(({ kind, bytes }) => ({ name: tr(PARTS[kind].name), bytes, tip: PARTS[kind].tip && tr(PARTS[kind].tip) })),
        { name: tr('Latest changes'), bytes: report.logBytes, tip: tr('On their way into the save') },
        { name: tr('Practice recordings'), bytes: report.practiceAudioBytes },
        { name: tr('Copies from before updates'), bytes: report.updateCopiesBytes, key: <DeleteCopies onDone={again} /> },
        ...(report.syncBytes > 0 ? [{ name: tr('Sync data'), bytes: report.syncBytes }] : []),
      ]} />
      <Limit bytes={report.shares.find(({ limitBytes }) => limitBytes !== null)!.limitBytes!} onSaved={again} />
    </>}
  </UsageFold>
}

/** Sounds and AI records share one limit. */
function Limit({ bytes, onSaved }: { bytes: number; onSaved: () => void }) {
  const tr = useI18n()
  const [entered, setEntered] = useState(String(Math.round(bytes / MB)))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const limit = /^\d+$/.test(entered.trim()) ? Number(entered.trim()) : null
  const valid = limit !== null && limit <= MOST
  const save = async () => {
    setBusy(true); setFailure(null)
    try { await invoke('save_inference_cache_settings', { capacityBytes: limit! * MB }); onSaved() }
    catch (error) { setFailure(error) }
    finally { setBusy(false) }
  }
  return <>
    <div className="one-row usage-limit">
      <label htmlFor="storage-limit">{tr('Keep up to')}</label>
      <input id="storage-limit" className="field" type="number" inputMode="numeric" min={0} max={MOST} step={1} value={entered} disabled={busy} onChange={event => setEntered(event.target.value)} />
      <span>{tr('MB')}</span>
      <button type="button" className="btn" disabled={busy || !valid || limit === Math.round(bytes / MB)} onClick={() => void save()}>{tr('Apply')}</button>
      <InfoTip>{tr('Sounds and AI records. The oldest go first.')}</InfoTip>
    </div>
    {!valid && entered.trim() !== '' && <p role="alert">{tr('Megabytes: 0 to {value0}', { value0: tr.number(MOST) })}</p>}
    {failure !== null && <ErrorNotice as="p" error={failure}>{errorMessage(failure)}</ErrorNotice>}
  </>
}

/** An update leaves the save as it was before beside the new one. Nothing reads it again unless something went wrong. */
function DeleteCopies({ onDone }: { onDone: () => void }) {
  const tr = useI18n()
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const remove = async () => {
    setBusy(true); setFailure(null)
    try { await invoke('delete_update_copies'); onDone() }
    catch (error) { setFailure(error); setBusy(false) }
  }
  return <span className="usage-keys">
    {asked
      ? <><span role="status">{tr('This cannot be undone.')}</span>
        <button type="button" className="btn danger" disabled={busy} onClick={() => void remove()}>{tr('Delete')}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => setAsked(false)}>{tr('Cancel')}</button></>
      : <button type="button" className="btn" onClick={() => setAsked(true)}>{tr('Delete')}</button>}
    {failure !== null && <ErrorNotice as="span" error={failure}>{errorMessage(failure)}</ErrorNotice>}
  </span>
}
