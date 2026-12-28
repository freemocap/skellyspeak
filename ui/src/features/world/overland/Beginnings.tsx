import type { CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useMapPane } from '../map-pane'
import { Glyph } from '../PixelArt'

/** A village that is a good first one: who receives the learner there, and in which language. */
export interface BeginningPlace { id: string; name: string; host: string; language: string; ink: string }

/** Offers somebody who has not been anywhere yet a few good places to begin with. */
export function Beginnings({ places, onLook, onReplay, onClose }: {
  places: readonly BeginningPlace[]
  onLook: (id: string) => void
  /** Tells the story of the beginning once more, also to somebody who has skipped it by mistake. */
  onReplay?: () => void
  onClose: () => void
}) {
  const tr = useI18n()
  const { pane, grips } = useMapPane<HTMLElement>({ id: 'map-start', inner: 'end', least: { width: 240, height: 110 } })
  return <section {...pane} className="overland-panel world-frame map-pane beginnings" aria-label={tr('Where do you want to start?')}>
    {grips}
    <header className="one-row"><h2 className="world-heading">{tr('Where do you want to start?')}</h2>
      <button type="button" className="world-button icon" aria-label={tr('Close')} onClick={onClose}><Glyph name="cross" /></button></header>
    <ul className="map-pane-body">{places.map(({ id, name, host, language, ink }) => <li key={id} style={{ '--tongue': ink } as CSSProperties}>
      <button type="button" className="world-button" onClick={() => onLook(id)}><i aria-hidden="true" /><strong>{tr('{name} in {place}', { name: host, place: name })}</strong><span>{language}</span></button>
    </li>)}</ul>
    <button type="button" className="md-term" onClick={onReplay}>{tr('Replay intro')}</button>
  </section>
}
