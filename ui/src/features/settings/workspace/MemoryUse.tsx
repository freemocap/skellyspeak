import { useI18n } from '../../../components/localization/i18n'
import { messageKey } from '../../../domain/localization'
import { usedMemory } from '../../../platform/diagnostics/interface-resources'
import { countedResources } from '../../../platform/diagnostics/resources'
import { megabytes, SizeTable, UsageFold } from './UsageFold'

/** What counts its bytes, by what somebody knows of it. The record in the log has every one of them by its own name. */
const PLACES: [RegExp, string][] = [
  [/^village/, messageKey('Village')],
  [/^sprites/, messageKey('Figures')],
  [/^sounds/, messageKey('Sounds')],
  [/^(?:globe|map|languages|opening)/, messageKey('Globe and map')],
]
const OTHER = messageKey('Other')

/** What the interface holds in memory at the moment. Sounds and pictures lie beside the memory of the program itself. */
export function MemoryUse() {
  const tr = useI18n()
  const measure = async () => {
    const held = new Map<string, number>()
    for (const { name, bytes } of countedResources()) {
      const place = PLACES.find(([known]) => known.test(name))?.[1] ?? OTHER
      held.set(place, (held.get(place) ?? 0) + bytes)
    }
    const program = usedMemory()
    return [...held].map(([name, bytes]) => ({ name: tr(name), bytes })).concat(program === null ? [] : { name: tr('The app'), bytes: program })
  }
  return <UsageFold name={tr('Memory')} read={measure} sum={rows => megabytes(tr, rows.reduce((sum, { bytes }) => sum + bytes, 0))}>
    {rows => <SizeTable rows={rows} />}
  </UsageFold>
}
