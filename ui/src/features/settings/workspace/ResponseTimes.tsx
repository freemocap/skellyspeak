import { useI18n } from '../../../components/localization/i18n'
import { messageKey } from '../../../domain/localization'
import type { TurnTiming } from '../../../generated/contracts'
import { invoke } from '../../../platform/ipc/tauri'
import { UsageFold } from './UsageFold'

/** What somebody waits for: their own words from the end of speaking on, the rest from the moment the message is sent.
 * The stages between them are in the log, one record for each message. */
const WAITS: { name: string; after: (timing: TurnTiming) => number | null }[] = [
  { name: messageKey('Your words'), after: timing => timing.understoodAfterMs },
  { name: messageKey('Answer'), after: timing => timing.firstWords },
  { name: messageKey('Voice'), after: timing => timing.firstSound },
]
const SHOWN = 10

function median(times: (number | null)[]): number | null {
  const known = times.filter(time => time !== null).sort((a, b) => a - b), half = known.length >> 1
  if (!known.length) return null
  return known.length % 2 ? known[half] : (known[half - 1] + known[half]) / 2
}

/** How long the last messages have waited for what. */
export function ResponseTimes() {
  const tr = useI18n()
  const seconds = (time: number | null) => time === null ? '–' : tr.number(time / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const answer = (list: TurnTiming[]) => median(list.map(WAITS[1].after))
  return <UsageFold name={tr('Response times')} read={() => invoke<TurnTiming[]>('get_turn_timings')}
    sum={list => list.length ? tr.number((answer(list) ?? 0) / 1000, { style: 'unit', unit: 'second', maximumFractionDigits: 1 }) : null}>
    {list => list.length === 0 ? <p>{tr('No messages since the app started')}</p> : <table className="usage-table usage-times">
      <thead><tr><th scope="col">{tr('Seconds until')}</th>{WAITS.map(({ name }) => <th key={name} scope="col">{tr(name)}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">{tr('Median')}</th>{WAITS.map(({ name, after }) => <td key={name}>{seconds(median(list.map(after)))}</td>)}</tr>
        {list.slice(-SHOWN).reverse().map(timing => <tr key={timing.turnId}>
          <th scope="row">{tr.date(timing.atMs, { timeStyle: 'short' })}</th>{WAITS.map(({ name, after }) => <td key={name}>{seconds(after(timing))}</td>)}
        </tr>)}
      </tbody>
    </table>}
  </UsageFold>
}
