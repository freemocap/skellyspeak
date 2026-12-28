import { useEffect, useRef } from 'react'
import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { SourceLink } from '../../../components/controls/SourceLink'
import { DetailDialog } from '../../../components/dialogs/DetailDialog'
import { useI18n } from '../../../components/localization/i18n'
import { STUDY_NAMES, STUDY_OF_GAMES, STUDY_OF_THE_RULE } from '../../../domain/links'
import { translatedName } from '../../../domain/localization'
import { drawnOn, heldAt } from '../../../domain/world/pace'
import { DIFFICULTY_LEVELS, type PaceReport, type TalkView } from '../../../generated/contracts'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { languageFor } from '../../../platform/ipc/tauri'
import { useSettingsStore } from '../../../state/settings/settings'
import { usePaceReport, usePaceStore, type Spoken } from '../../../state/world/pace'
import { useWorldStore } from '../../../state/world/world'
import { Glyph } from '../PixelArt'
import { Climb } from './Climb'
import { PaceHistory } from './PaceHistory'
import { PaceRule } from './PaceRule'
import { useNext } from './PaceGauge'
import { SIDES, STEP_WORDS, TITLES } from './words'

/** Everything about how hard talks are, in one place: where the learner stands, the rule and how fast it goes, how every
 * talk went, and what the AI is told. */
export function PaceScreen() {
  const open = usePaceStore(state => state.open)
  return open && <Opened spoken={open} />
}

function Opened({ spoken }: { spoken: Spoken }) {
  const tr = useI18n()
  const { error, busy, hide, show, steer } = usePaceStore()
  const report = usePaceReport(spoken)
  const title = tr('Difficulty')
  /** What is spoken there: the language, and which of its varieties where there are several. */
  const nameOf = ({ languageId, varietyId }: Spoken) => {
    const language = languageFor(languageId, varietyId), variety = language && language.varieties.length > 1 ? language.varieties.find(({ id }) => id === varietyId) : undefined
    return [language && translatedName(tr.locale, language.name), variety && translatedName(tr.locale, variety.label)].filter(Boolean).join(' · ')
  }
  const follows = report?.pace.follows
  // A talk that is going on in this language stays where it began.
  const talk = useWorldStore(({ snapshot, visit }) => {
    const village = visit && snapshot?.villages.find(({ id }) => id === visit.villageId)
    const host = village && village.languageId === spoken.languageId && village.varietyId === spoken.varietyId ? village.npcs.find(({ id }) => id === visit.npcId) : undefined
    return host ? (visit!.inside && host.room ? host.room : host.talk) : null
  })
  return <DetailDialog title={title} size="wide" className="pace-dialog world-frame" closeControl="content" onClose={hide}>
    <header className="pace-head one-row">
      <h2 className="world-heading">{title}<small>{nameOf(spoken)}</small></h2>
      {report && <SegmentedChoice label={title} value={follows ? 'follow' : 'stay'} disabled={busy}
        options={[['follow', tr('Adaptive'), tr('Follows your talks')], ['stay', tr('Fixed'), tr('Stays where you set it')]]}
        onChange={way => void steer(spoken, way === 'follow' ? { kind: 'follow' } : { kind: 'stay', level: DIFFICULTY_LEVELS[drawnOn(report.pace, talk).understanding.step] })} />}
      <button type="button" className="world-button icon" aria-label={tr('Close')} title={tr('Close')} onClick={hide}><Glyph name="cross" /></button>
    </header>
    {report && report.others.length > 0 && <p className="pace-others row-scroll">{report.others.map(other => <button key={`${other.languageId}/${other.varietyId}`} type="button" className="world-link" onClick={() => show(other)}>{nameOf(other)}: {tr(STEP_WORDS.understanding[heldAt(other, null).understanding].name)}</button>)}</p>}
    {error && <p className="pace-trouble" role="alert">{error}</p>}
    {report ? <Report report={report} spoken={spoken} talk={talk} /> : !error && <p className="world-note" role="status">{tr('Loading…')}</p>}
  </DetailDialog>
}

function Report({ report, spoken, talk }: { report: PaceReport; spoken: Spoken; talk: TalkView | null }) {
  const tr = useI18n()
  const next = useNext()
  const { busy, steer, read } = usePaceStore()
  const { pace, numbers, judged } = report
  const saving = useSettingsStore(state => state.savingPreference)
  const setPacing = useSettingsStore(state => state.setPacing)
  const sides = drawnOn(pace, talk)
  const { follows } = pace
  const study = (link: keyof typeof STUDY_NAMES) => <button type="button" className="world-link" onClick={() => void openExternalLink(link)}>{STUDY_NAMES[link]}</button>
  // Whatever the learner does with the reins can be heard.
  const height = sides.understanding.step + sides.speaking.step
  const before = useRef(height)
  useEffect(() => {
    if (height !== before.current) playEffect({ kind: height > before.current ? 'climb' : 'descend' })
    before.current = height
  }, [height])

  return <>
    <div className="pace-sides">{SIDES.map(side => {
      const words = STEP_WORDS[side], standing = sides[side], here = words[standing.step]
      return <section key={side} className="pace-side" data-side={side} aria-label={tr(TITLES[side])}>
        <h3 className="pace-here" title={tr(here.about)}><small>{tr(TITLES[side])}</small> {tr(here.name)}</h3>
        <Climb standing={standing} words={words} label={tr(TITLES[side])} disabled={busy}
          onStep={follows ? step => void steer(spoken, { kind: 'place', side, step }) : side === 'understanding' ? step => void steer(spoken, { kind: 'stay', level: DIFFICULTY_LEVELS[step] }) : undefined} />
        <p className="pace-next">{follows || side === 'understanding' ? next(side, standing, follows) : tr('Set by the level')}</p>
        {follows && side === 'speaking' && !judged && <p className="world-note">{tr('Assessment is off, so this side stays.')}</p>}
      </section>
    })}</div>
    <div className="pace-parts">
      {follows && <section aria-label={tr('Rules')}>
        <h3 className="part-title">{tr('Rules')}</h3>
        <PaceRule numbers={numbers} busy={saving} onSpeed={speed => void setPacing({ speed }).then(() => Promise.all([read(spoken), useWorldStore.getState().refresh()]))} />
      </section>}
      <section aria-label={tr('History')}>
        <h3 className="part-title">{tr('History')}</h3>
        <PaceHistory events={report.events} />
      </section>
      <section className="folds">
        <details><summary><Glyph name="onward" />{tr('AI prompt')}</summary>
          {SIDES.map(side => <div key={side} className="pace-told">
            <h4>{tr(TITLES[side])}</h4>
            {(side === 'understanding' ? report.talk : report.ask).map((told, nth) => <details key={nth} open={nth === sides[side].step || undefined} data-now={nth === sides[side].step || undefined}>
              <summary>{tr(STEP_WORDS[side][nth].name)}</summary><p lang="en" dir="ltr">{told}</p></details>)}
          </div>)}
        </details>
        <details><summary><Glyph name="onward" />{tr('Sources')}</summary>
          <ul className="pace-why">
            <li>{tr('Up-down method of hearing tests')} {study(STUDY_OF_THE_RULE)}</li>
            <li>{tr('Games that adapt are played up to 9% longer.')} {study(STUDY_OF_GAMES)}</li>
            <li><SourceLink path="native/src/learning/learner/pacing/rule.rs">{tr('Source code')}</SourceLink></li>
          </ul>
        </details>
      </section>
    </div>
  </>
}
