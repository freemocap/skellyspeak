import { useState, type ReactNode } from 'react'
import { InfoTip } from '../../../components/controls/InfoTip'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { errorMessage } from '../../../platform/diagnostics/error-details'

/** Something that the app takes, measured when it is opened: its sum beside the name, and what it is made of under it. */
export function UsageFold<T>({ name, read, sum, children }: { name: string; read: () => Promise<T>; sum: (value: T) => string | null; children: (value: T, again: () => void) => ReactNode }) {
  const tr = useI18n()
  const [value, setValue] = useState<T | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const measure = () => { setFailure(null); read().then(setValue, setFailure) }
  return <details className="usage" onToggle={event => { if (event.currentTarget.open) measure() }}>
    <summary>{name}{value !== null && <span className="usage-sum">{sum(value)}</span>}</summary>
    {failure !== null && <ErrorNotice as="p" error={failure}>{errorMessage(failure)} <button type="button" className="btn" onClick={measure}>{tr('Try again')}</button></ErrorNotice>}
    {value !== null ? children(value, measure) : failure === null && <p role="status">{tr('Loading…')}</p>}
  </details>
}

export interface SizeRow { name: string; bytes: number; tip?: string; key?: ReactNode }

/** Each part with its share of the whole, the largest first. */
export function SizeTable({ rows }: { rows: SizeRow[] }) {
  const tr = useI18n()
  const shown = rows.filter(({ bytes }) => bytes > 0).sort((a, b) => b.bytes - a.bytes)
  const whole = shown.reduce((sum, { bytes }) => sum + bytes, 0)
  return <table className="usage-table"><tbody>{shown.map(({ name, bytes, tip, key }) => <tr key={name}>
    <th scope="row">{name}{tip && <InfoTip>{tip}</InfoTip>}{key}</th>
    <td className="usage-share" aria-hidden="true"><span style={{ inlineSize: `${bytes / whole * 100}%` }} /></td>
    <td>{megabytes(tr, bytes)}</td>
  </tr>)}</tbody></table>
}

/** In the unit that the interface language writes. */
export function megabytes(tr: ReturnType<typeof useI18n>, bytes: number): string {
  const size = bytes / 1_000_000
  return tr.number(size, { style: 'unit', unit: 'megabyte', maximumFractionDigits: size < 0.1 ? 2 : size < 10 ? 1 : 0 })
}
