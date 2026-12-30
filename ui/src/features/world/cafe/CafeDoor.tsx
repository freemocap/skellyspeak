import { useI18n } from '../../../components/localization/i18n'
import type { CafeGoodView, CafePolicy, CafeView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { dish } from '../art/dishes'
import { glyph } from '../art/glyphs'
import { HowTo, HowToKey, useHowTo, type Step } from '../HowTo'
import { Good } from './Shelf'

/** What whoever serves does for a guest, one thing after the other. */
export function useServing(): readonly Step[] {
  const tr = useI18n()
  return [
    { art: glyph('voice'), text: tr('Listen to the guest') },
    { art: dish('coffee') ?? glyph('bag'), text: tr('Press what they want') },
    { art: glyph('heart'), text: tr('Serve it') },
  ]
}

/** Before a shift: what is on the menu by now, said by whoever presses it, and the ways in. */
export function CafeDoor({ view, policy, language, onName, onBegin }: { view: CafeView | null; policy: CafePolicy; language: LanguageInfo; onName: (text: string) => void; onBegin: (rush: boolean) => void }) {
  const tr = useI18n()
  const how = useHowTo(view && view.shifts), steps = useServing()
  return <div className="gym-board"><section className="world-frame gym-door cafe-door" aria-label={tr('Café')}>
    <div className="gym-door-head one-row"><h2 className="world-heading">{tr('Bring guests what they order')}</h2><HowToKey {...how} /></div>
    {how.shown && <HowTo steps={steps} />}
    {view && <Menu goods={view.menu} language={language} onName={onName} />}
    <footer>
      <button type="button" className="world-button primary" disabled={!view} onClick={() => onBegin(false)} autoFocus>{tr('Begin')}</button>
      {view?.rushOpen && <RushKey seconds={policy.rush.seconds} best={view.bestRush} onRush={() => onBegin(true)} />}
    </footer>
  </section></div>
}

/** Several guests at a time, against the clock. */
export function RushKey({ seconds, best, onRush }: { seconds: number; best: number | null; onRush: () => void }) {
  const tr = useI18n()
  return <button type="button" className="world-button" onClick={onRush}>{tr('Rush, {seconds} s', { seconds })}{best !== null && <small>{tr('Best {count}', { count: best })}</small>}</button>
}

/** Things from the menu, with what they are called. Each of them says its name when it is pressed. */
export function Menu({ goods, language, onName }: { goods: readonly CafeGoodView[]; language: LanguageInfo; onName: (text: string) => void }) {
  const tr = useI18n()
  return <ul className="cafe-menu">{goods.map(good => <li key={good.id}>
    <button type="button" className="cafe-named" title={tr(good.label)} aria-label={`${good.name}: ${tr(good.label)}`} onClick={() => onName(good.name)}>
      <Good id={good.id} /><span lang={language.languageTag} dir={language.direction}>{good.name}</span>
    </button>
  </li>)}</ul>
}
