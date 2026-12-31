import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { CafeGoodView, CafePolicy, CafeView } from '../../../generated/contracts'
import { dish } from '../art/dishes'
import { glyph } from '../art/glyphs'
import { HowTo, HowToKey, useHowTo, type Step } from '../HowTo'
import { Difficulty } from '../lines/Difficulty'
import { LineList } from '../lines/LineList'
import { Good, goodLine, type Lines } from './goods'

/** What whoever serves does for a guest, one thing after the other. */
export function useServing(): readonly Step[] {
  const tr = useI18n()
  return [
    { art: glyph('voice'), text: tr('Listen to the guest') },
    { art: dish('coffee') ?? glyph('bag'), text: tr('Press what they want') },
    { art: glyph('heart'), text: tr('Serve it') },
  ]
}

/** Before a shift: how long orders are to be, what is on the menu by now, with what each thing is called, and the ways in. */
export function CafeDoor({ view, policy, lines, challenge, trouble, onBegin }: { view: CafeView | null; policy: CafePolicy; lines: Lines; /** Which step somebody has chosen, or null as long as it goes by itself. */ challenge: { value: number | null; onChange: (value: number | null) => void }; /** Why something could not be heard. */ trouble?: ReactNode; onBegin: (rush: boolean) => void }) {
  const tr = useI18n()
  const how = useHowTo(view && view.shifts), steps = useServing()
  return <div className="gym-board"><section className="world-frame gym-door cafe-door" aria-label={tr('Café')}>
    <div className="gym-door-head one-row"><h2 className="world-heading">{tr('Bring guests what they order')}</h2><HowToKey {...how} /></div>
    {how.shown && <HowTo steps={steps} />}
    {view && <div className="gym-choices"><Difficulty {...challenge} follows={view.step} least={1} most={view.steps} step={1} /></div>}
    {view && <Menu label={tr('On the menu')} goods={view.menu} lines={lines} />}
    {trouble}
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

/** Things from the menu, with what they are called: each of these can be heard, and its words open. The pictures say that it is a menu,
 * so there is only a title where there is more to say about it. */
export function Menu({ label, title, goods, lines: { language, varietyId, about, help, voice }, switches = true }: { label: string; title?: string; goods: readonly CafeGoodView[]; lines: Lines; switches?: boolean }) {
  return <>
    {(title || switches) && <div className="gym-ahead one-row">{title && <strong>{title}</strong>}{switches && <HelpSwitches {...help} />}</div>}
    <LineList label={label} lines={goods.map(good => goodLine(good, varietyId))} about={about} shown={help.shown} language={language} voice={voice} lead={({ id }) => <span className="cafe-picture"><Good id={id} scale={2} /></span>} />
  </>
}
