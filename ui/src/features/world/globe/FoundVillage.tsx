import { useMemo, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import { seedFrom } from '../../../domain/world/noise'
import type { CreateVillageInput, WorldCatalog } from '../../../generated/contracts'
import { languageFor, languages } from '../../../platform/ipc/tauri'
import { minimap } from '../art/minimap'
import type { Covered } from '../covered'
import { PixelArt } from '../PixelArt'
import { homeOf } from '../residents'
import { ScenePanel } from '../ScenePanel'
import { Postcard } from './Postcard'
import type { Destination } from './PostcardStrip'

/** The step between pressing a place and living there: who will be there, what they
 * speak, and how the village is laid out. Everything is already chosen, so founding
 * it takes one press; the rest can be changed first. */
export function FoundVillage({ destination, catalog, now, busy, onFound, onClose, onCover }: {
  destination: Destination
  catalog: WorldCatalog
  now: Date
  busy: boolean
  onFound: (input: CreateVillageInput) => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const { region } = destination
  const label = translatedName(tr.locale, region.label)
  const [templateId, setTemplateId] = useState(region.default_template)
  const [languageId, setLanguageId] = useState(region.default_language)
  const [varietyId, setVarietyId] = useState(region.default_variety)
  const [name, setName] = useState(label)
  // Only languages somebody in the bundled regions speaks can fill a village.
  const offered = useMemo(() => {
    const spoken = new Set(catalog.regions.regions.map(entry => entry.default_language))
    return languages().filter(entry => spoken.has(entry.code)).sort((a, b) => translatedName(tr.locale, a.name).localeCompare(translatedName(tr.locale, b.name), tr.browserLocale))
  }, [catalog, tr])
  const layouts = useMemo(() => catalog.templates.templates.map(template => ({ template, art: minimap(template.setting, template.layout_slots, region.look, seedFrom(region.id) % 1000) })), [catalog, region])
  const language = languageFor(languageId, varietyId)
  const people = homeOf(catalog, region.id, languageId, varietyId)
  if (!language || !people) throw new Error(`Nobody in the bundled regions speaks ${languageId}.`)
  const variety = language.varieties.find(entry => entry.id === varietyId)

  return <ScenePanel label={label} onClose={onClose} onCover={onCover} heading={<h2 className="world-heading">{label}</h2>}
    footer={<button type="button" className="world-button primary" disabled={busy || name.trim() === ''}
      onClick={() => onFound({ regionId: region.id, templateId, name: name.trim(), languageId, varietyId, flavor: null })}>{tr('Settle here')}</button>}>
    <Postcard region={region} people={people} catalog={catalog} now={now} framing="group" />
    <div className="place-speech">
      <p className="greeting"><span lang={language.languageTag} dir={language.direction}>{language.greeting.text}</span></p>
      <p className="world-note">{language.greeting.romanized && <>{language.greeting.romanized}<br /></>}{translatedName(tr.locale, language.name)}{variety && ` · ${translatedName(tr.locale, variety.label)}`}</p>
    </div>
    <fieldset className="layouts">
      <legend className="part-title">{tr('Layout')}</legend>
      {layouts.map(({ template, art }) => <label key={template.id}>
        <input type="radio" className="sr-only" name="layout" value={template.id} checked={template.id === templateId} onChange={() => setTemplateId(template.id)} />
        <PixelArt art={art} />
        <span>{tr(template.label)}</span>
      </label>)}
    </fieldset>
    <details className="world-more">
      <summary>{tr('Change the name or language')}</summary>
      <label className="world-field"><span>{tr('Village name')}</span><input type="text" value={name} maxLength={60} dir="auto" onChange={event => setName(event.target.value)} /></label>
      <label className="world-field"><span>{tr('Language')}</span><select value={languageId} onChange={event => {
        const next = languageFor(event.target.value)
        if (!next) return
        setLanguageId(next.code)
        setVarietyId(homeOf(catalog, region.id, next.code, next.defaultVariety)?.default_variety ?? next.defaultVariety)
      }}>{offered.map(entry => <option key={entry.code} value={entry.code}>{translatedName(tr.locale, entry.name)}</option>)}</select></label>
      {language.varieties.length > 1 && <label className="world-field"><span>{tr('Variety')}</span><select value={varietyId} onChange={event => setVarietyId(event.target.value)}>
        {language.varieties.map(entry => <option key={entry.id} value={entry.id}>{translatedName(tr.locale, entry.label)}</option>)}
      </select></label>}
    </details>
  </ScenePanel>
}
