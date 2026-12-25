import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import type { WorldCatalog } from '../../../generated/contracts'
import type { Covered } from '../covered'
import { ScenePanel } from '../ScenePanel'
import { Greeting } from './Greeting'
import { Postcard } from './Postcard'
import type { Destination } from './PostcardStrip'

/** A place whose village is still being made. There is nowhere to walk about in yet, but its language
 * can be learned all the same. */
export function ClosedPlace({ destination: { region, language }, catalog, now, onLearn, onClose, onCover }: {
  destination: Destination
  catalog: WorldCatalog
  now: Date
  onLearn: (language: string, variety: string) => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const label = translatedName(tr.locale, region.label)
  return <ScenePanel label={label} onClose={onClose} onCover={onCover} heading={<h2 className="world-heading">{label}</h2>}
    footer={<button type="button" className="world-button primary" onClick={() => onLearn(language.code, region.default_variety)}>{tr('Learn {value0}', { value0: translatedName(tr.locale, language.name) })}</button>}>
    <Postcard region={region} catalog={catalog} now={now} framing="group" />
    <Greeting language={language} varietyId={region.default_variety} />
    <p className="world-note">{tr('The village here is still being made. You can already talk and practise in its language.')}</p>
  </ScenePanel>
}
