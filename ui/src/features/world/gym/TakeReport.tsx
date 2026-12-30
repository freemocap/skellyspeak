import { DetailDialog } from '../../../components/dialogs/DetailDialog'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { TakeMeasures } from '../../../components/learning/TakeMeasures'
import { WordPairs } from '../../../components/learning/WordPairs'
import { useI18n } from '../../../components/localization/i18n'
import type { AudioInspection } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { drillAttempts } from '../../../platform/ipc/drill'
import { Glyph } from '../PixelArt'
import { useLoaded } from './useLoaded'

/** Everything that was measured of one take, as Practice shows it: the words that were wanted over those that were understood,
 * and how long both of them took. */
export function TakeReport({ itemId, recordingId, take, target, rtl, onClose }: { itemId: string; recordingId: string; take: AudioInspection; target: AudioInspection | null; rtl: boolean; onClose: () => void }) {
  const tr = useI18n()
  const attempt = useLoaded(recordingId, async () => (await drillAttempts(itemId)).attempts.find(({ transcriptionAttemptId }) => transcriptionAttemptId === recordingId) ?? null)
  const words = attempt.value?.comparison.words ?? []
  return <DetailDialog title={tr('What was measured')} className="world-frame gym-report" capture="preserve" closeControl="content" onClose={onClose}>
    <header className="gym-report-head one-row"><h2 className="world-heading">{tr('What was measured')}</h2><button type="button" className="world-button icon" aria-label={tr('Close')} title={tr('Close')} onClick={onClose}><Glyph name="cross" /></button></header>
    {attempt.failure ? <ErrorNotice error={attempt.failure} dismissible={false} onRetry={async () => attempt.retry()}>{errorMessage(attempt.failure)}</ErrorNotice>
      : <WordPairs words={words} rtl={rtl} />}
    <TakeMeasures take={take} reference={target} words={words.filter(({ kind }) => kind !== 'extra').length} />
  </DetailDialog>
}
