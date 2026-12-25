import { useEffect, useState } from 'react'
import type { EffortProgress, LanguageTotals } from '../../generated/contracts'
import { getLanguageTotals } from '../../platform/ipc/skill-evidence'
import { errorMessage } from '../../platform/diagnostics/error-details'

function revisionKey(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'object') return String(value)
  const record = value as Record<string, unknown>
  if ('partnerUnderstood' in record) {
    return `effort:${record.target ?? ''}|${record.partnerUnderstood}|${record.revisionsSent}|${record.practiceAttempts}|${record.explorations}|${record.bot}`
  }
  if ('profile' in record && record.profile && typeof record.profile === 'object') {
    const profile = record.profile as Record<string, unknown>
    const records = Array.isArray(record.records) ? record.records.length : 0
    return `evidence:${record.target ?? ''}|${profile.xp ?? ''}|${record.conversation_count ?? ''}|${records}|${JSON.stringify(profile.choices ?? null)}`
  }
  return JSON.stringify(value)
}

/** Per-language totals for the learner's languages, refreshed whenever the evidence
 * or effort counts actually change. Only languages in `included` are kept, in
 * that set's membership; ordering is the table's job. */
export function useLanguageTotals(evidence: unknown, effort: unknown, included: readonly string[] | undefined) {
  const [state, setState] = useState<{ rows: LanguageTotals[] | null; error: string | null }>({ rows: null, error: null })
  const evidenceKey = revisionKey(evidence)
  const effortKey = revisionKey(effort)
  useEffect(() => {
    let current = true
    void getLanguageTotals()
      .then(rows => { if (current) setState({ rows, error: null }) })
      .catch(error => { if (current) setState(previous => ({ rows: previous.rows, error: errorMessage(error) })) })
    return () => { current = false }
  }, [evidenceKey, effortKey])
  const rows = state.rows && included ? state.rows.filter(row => included.includes(row.target)) : state.rows
  const sum = (field: 'partnerUnderstood' | 'revisionsSent' | 'practiceAttempts' | 'explorations' | 'bot') =>
    state.rows!.reduce((total, row) => total + row[field], 0)
  const globalEffort: EffortProgress | null = state.rows ? {
    target: '', recent: [], partnerUnderstood: sum('partnerUnderstood'),
    revisionsSent: sum('revisionsSent'), practiceAttempts: sum('practiceAttempts'), explorations: sum('explorations'), bot: sum('bot'),
  } : null
  return { rows, globalEffort, error: state.error, globalXp: state.rows ? state.rows.reduce((sum, row) => sum + row.xp, 0) : null }
}
