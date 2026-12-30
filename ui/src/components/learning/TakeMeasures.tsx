import { speechTiming, type SpeechTiming } from '../../domain/drill/timing'
import type { AudioInspection } from '../../generated/contracts'
import { useI18n } from '../localization/i18n'
import { useSeconds } from '../media/InspectionTracks'

/** How a take used its time, beside the voice it was held against: measured from the sound, and never a judgement. `words` is how
 * many there are to say. */
export function TakeMeasures({ take, reference, words }: { take: AudioInspection | null; reference: AudioInspection | null; words: number }) {
  const tr = useI18n()
  const seconds = useSeconds()
  const yours = take && speechTiming(take.activity, words)
  const theirs = reference && speechTiming(reference.activity, words)
  const pace = (timing: SpeechTiming | null) => !timing || timing.wordsPerSecond === null ? tr("—")
    : tr("{value0} words/s", { value0: tr.number(timing.wordsPerSecond, { maximumFractionDigits: 1 }) })
  const pauses = (timing: SpeechTiming | null) => !timing ? tr("—") : timing.longestPause === null ? tr("None")
    : tr("{value0} · longest {value1}", { value0: String(timing.pauses), value1: seconds(timing.longestPause) })
  const measures = [
    { label: tr("Length"), yours: take ? seconds(take.duration) : tr("—"), theirs: reference ? seconds(reference.duration) : tr("—") },
    { label: tr("Speaking time"), yours: yours ? seconds(yours.speaking) : tr("—"), theirs: theirs ? seconds(theirs.speaking) : tr("—") },
    { label: tr("Pace"), yours: pace(yours), theirs: pace(theirs) },
    { label: tr("Pauses inside"), yours: pauses(yours), theirs: pauses(theirs) },
  ]
  return <table className="drill-measures" title={tr("Measured from the sound")}>
    <thead><tr><td /><th scope="col">{tr("You")}</th><th scope="col">{tr("Reference")}</th></tr></thead>
    <tbody>{measures.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.yours}</td><td>{row.theirs}</td></tr>)}</tbody>
  </table>
}
