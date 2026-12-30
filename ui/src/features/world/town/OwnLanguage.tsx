import { useState } from 'react'
import { SourceLink } from '../../../components/controls/SourceLink'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import { amongThemselves } from '../../../domain/world/spoken-there'
import type { VillageView } from '../../../generated/contracts'
import { Glyph } from '../PixelArt'

/** The villages where somebody has read it already, for as long as the app is open. */
const read = new Set<string>()

/** Says in a corner why people here do not talk in the language of the place. */
export function OwnLanguage({ village, language, open }: { village: VillageView; language: string; open: readonly string[] }) {
  const tr = useI18n()
  const [, setClosed] = useState(0)
  const own = amongThemselves(village.globeLat, village.globeLon, village.languageId, open)
  if (!own || read.has(village.id)) return null
  const theirs = own.tongues.slice(0, 2).map((tongue, nth) => <span key={tongue.code}>{nth > 0 && ' · '}<OwnName lang={tongue.code} dir="auto">{tongue.own}</OwnName></span>)
  return <aside className="own-language world-frame" aria-label={tr('The language of this place')}>
    <p><strong>{tr('People here speak:')} {theirs}</strong></p>
    <p>{own.supported ? tr('They still speak {language}: you met before their language was added.', { language }) : tr('Not supported yet: they speak {language}.', { language })}</p>
    {!own.supported && <SourceLink path="content/languages/LANGUAGES_README.md">{tr('How to add a language')}</SourceLink>}
    <button type="button" className="world-button icon" aria-label={tr('Close')} onClick={() => { read.add(village.id); setClosed(count => count + 1) }}><Glyph name="cross" /></button>
  </aside>
}
