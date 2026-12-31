import { useMemo } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { SquarePersonView, SquareView } from '../../../generated/contracts'
import { glyph } from '../art/glyphs'
import { passerBy } from '../art/passers-by'
import { crop } from '../art/pixels'
import { focused } from '../focused'
import { HowTo, HowToKey, useHowTo } from '../HowTo'
import { Difficulty } from '../lines/Difficulty'
import { Glyph } from '../PixelArt'

/** Whoever stands for everybody in the crowd, and as much of them as there is room for. */
const SOMEBODY: SquarePersonView = {
  look: { skin: 'tan', hair: 'orange', cut: 'curly', headwear: 'none', top: 'cobalt', bottom: 'teal', skirt: false, apron: null, beard: false, glasses: true }, mustache: false, earrings: false, tie: false, flower: false, holds: null, seed: 3,
}
const FACE = [11, 7, 42, 42] as const

/** Before a round: how it goes, how hard it is to be, and the best one so far. */
export function SquareDoor({ view, challenge, onBegin }: { view: SquareView | null; challenge: { value: number | null; onChange: (value: number | null) => void }; onBegin: () => void }) {
  const tr = useI18n(), how = useHowTo(view && view.rounds), face = useMemo(() => crop(passerBy(SOMEBODY), ...FACE), [])
  return <div className="gym-board"><section className="world-frame gym-door square-door" aria-label={tr('Square')}>
    <div className="gym-door-head one-row"><h2 className="world-heading">{tr('Who are they looking for?')}</h2><HowToKey {...how} /></div>
    {how.shown && <HowTo steps={[{ art: glyph('voice'), text: tr('They describe a person') }, { art: face, scale: 1, text: tr('Press that person') }, { art: glyph('coin'), text: tr('Sooner pays more') }]} />}
    <div className="gym-choices"><Difficulty {...challenge} follows={view && view.follows} /></div>
    {view && view.best !== null && <p className="world-note square-best"><span>{tr('Best {count}', { count: view.best })}<Glyph name="coin" scale={1} /></span></p>}
    <button type="button" className="world-button primary" disabled={!view} onClick={onBegin} ref={view ? focused : undefined}>{tr('Begin')}</button>
  </section></div>
}
