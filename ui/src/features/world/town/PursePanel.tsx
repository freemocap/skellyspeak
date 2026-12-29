import { useI18n } from '../../../components/localization/i18n'
import type { WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { Goods } from './Goods'
import { ScenePanel } from '../ScenePanel'
import { useReasons } from '../Signs'

const LATEST = 6

/** What is in the bag, and the last few coins that came or went. What brings them is in the rules. */
export function PursePanel({ snapshot, catalog, onRules, onBoard, onClose }: { snapshot: WorldSnapshot; catalog: WorldCatalog; onRules: () => void; onBoard?: () => void; onClose: () => void }) {
  const tr = useI18n()
  const called = useReasons()
  return <ScenePanel label={tr('Bag and coins')} onClose={onClose} heading={<h2 className="world-heading">{tr('Bag and coins')}</h2>}>
    <Goods items={snapshot.inventory} catalog={catalog} label={tr('In your bag')} empty={tr('Your bag is empty.')} />
    {snapshot.recentLedger.length > 0 && <section className="scene-panel-part" aria-label={tr('Latest')}>
      <h3 className="part-title">{tr('Latest')}</h3>
      <table className="world-table"><tbody>{snapshot.recentLedger.slice(0, LATEST).map(entry => <tr key={entry.id}>
        <th scope="row">{called(entry)}</th>
        <td data-spent={entry.delta < 0 ? '' : undefined}>{tr.number(entry.delta, { signDisplay: 'always' })}</td>
      </tr>)}</tbody></table>
    </section>}
    <button type="button" className="world-link" onClick={onRules}>{tr('How the village works')}</button>
    {onBoard && <button type="button" className="world-link" onClick={onBoard}>{tr('SkellyNet Message Board')}</button>}
  </ScenePanel>
}
