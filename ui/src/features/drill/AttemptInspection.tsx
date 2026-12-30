import { useI18n } from '../../components/localization/i18n'
import { PracticeCredit } from '../../components/learning/PracticeCredit'
import { ToolbarIcon } from '../../components/controls/ToolbarIcon'
import { TakeMeasures } from '../../components/learning/TakeMeasures'
import { WordPairs } from '../../components/learning/WordPairs'
import { TargetPhrase } from '../../components/reading/TargetPhrase'
import type { AudioInspection, DrillAttemptView } from '../../generated/contracts'
import { facts, match } from './AttemptLog'

/** The full report for one take, measured against the phrase and against the
 * reference reading. The recordings themselves are drawn in the comparison
 * beside it; this card states what was measured from them.
 *
 * Everything shown is something native established. Where a measurement is
 * missing the card says so rather than leaving a gap that reads as zero. */
export function AttemptInspection({ attempt, audio, reference, rtl, onDelete, deleting }: {
  attempt: DrillAttemptView
  audio: AudioInspection | null
  reference: AudioInspection | null
  /** The phrase's script direction, which orders its word marks. */
  rtl: boolean
  onDelete: () => void
  deleting: boolean
}) {
  const tr = useI18n()
  const comparison = attempt.comparison
  const words = comparison.words
  const exact = words.filter(word => word.kind === 'same').length
  const counted = words.filter(word => word.kind !== 'extra').length
  const recording = attempt.audioPrunedAt !== null ? { value: tr("Removed"), note: tr("Recording deleted to save space. The text stays.") }
    : attempt.audioBytes === null ? { value: tr("Not kept"), note: tr("Storage is set to keep no recordings.") }
    : { value: tr("{value0} kB", { value0: tr.number(Number(attempt.audioBytes) / 1000, { maximumFractionDigits: 0 }) }), note: null }

  return (
    <section className="drill-inspection" aria-label={tr("Attempt {value0}", { value0: String(attempt.sequence) })}>
      <div className="drill-inspection-head one-row">
        <h2>{tr("Attempt {value0}", { value0: String(attempt.sequence) })}</h2>
        <time className="drill-attempt-when" dateTime={attempt.createdAt} title={tr.dateTime(new Date(attempt.createdAt))}>{tr.date(new Date(attempt.createdAt), { timeStyle: 'short' })}</time>
        <span className="drill-inspection-facts row-scroll">{facts(comparison, tr).map(fact => <span key={fact.label} className="drill-chip" data-tone={fact.tone}>{fact.label}</span>)}
        {comparison.reliability?.accepted !== false && <span className="drill-inspection-words">{tr("{value0}/{value1} words exact", { value0: String(exact), value1: String(counted) })}</span>}
        <span className="drill-inspection-words">{recording.value}</span></span>
        <span className="drill-inspection-score">{match(comparison, tr)}</span>
        {attempt.countedAsPractice && <PracticeCredit size={16} />}
        <button type="button" className="btn drill-remove" disabled={deleting} onClick={onDelete}
          aria-label={tr("Delete attempt {value0}", { value0: String(attempt.sequence) })} title={tr("Delete attempt {value0}", { value0: String(attempt.sequence) })}>
          <ToolbarIcon name="trash" size={14} />
        </button>
      </div>
      {recording.note && <p className="drill-inspection-note">{recording.note}</p>}

      {comparison.reliability?.accepted === false ? <TargetPhrase text={attempt.transcript} addToDrill={false} /> : <WordPairs comparison={comparison} rtl={rtl} />}
      {comparison.scriptNote === 'mismatch' && <p role="note">{tr("The transcript uses another script. The score is the same.")}</p>}

      <TakeMeasures take={audio} reference={reference} words={counted} />

      {/* The summary above is a reading of these numbers, never a replacement
          for them: the measurement the comparison actually produced stays here. */}
      <details className="drill-comparison">
        <summary>{tr("Comparison details")}</summary>
      {comparison.reliability && <p className="drill-inspection-note">{tr("Lowest confidence of the speech model: {value0}", {
        value0: tr.number(comparison.reliability.minimumConfidence, { style: 'percent', maximumFractionDigits: 0 }),
      })}</p>}
        <p>{tr("Characters matching the card, after {value0}", { value0: comparison.normalizations.length ? comparison.normalizations.join(', ') : tr("no normalization") })}</p>
        <dl>
          <dt>{tr("Policy")}</dt><dd>{comparison.policy}</dd>
          <dt>{tr("Character error rate")}</dt>
          <dd>{comparison.characterErrorRate === null ? tr("Not measurable")
            : tr.number(comparison.characterErrorRate, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
          <dt>{tr("Edits")}</dt>
          <dd>{tr("{value0} of {value1} characters", { value0: String(comparison.edits), value1: String(comparison.referenceGraphemes) })}</dd>
          <dt>{tr("Normalized before comparing")}</dt>
          <dd>{comparison.normalizations.length ? comparison.normalizations.join(', ') : tr("Nothing")}</dd>
        </dl>
      </details>
    </section>
  )
}
