import { useMemo } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { SavedGlossText } from '../../../components/reading/SavedGlossText'
import type { CafeGoodView, GlossSegment } from '../../../generated/contracts'
import type { About } from '../lines/useAbout'
import { Good, goodLine, type Lines } from './goods'

/** Everything there is to put on the tray. The picture is the key that does it, and under it stands what it is called, for whoever
 * wants to read that. */
export function Shelf({ menu, tray, words, full, away, lines, onPut }: {
  menu: readonly CafeGoodView[]
  tray: readonly string[]
  words: boolean
  full: boolean
  /** Something else stands in its place for now, and it keeps its room. */
  away: boolean
  lines: Lines
  onPut: (good: string) => void
}) {
  const tr = useI18n()
  return <div className="cafe-shelf" role="group" aria-label={tr('On the menu')} inert={away} data-away={away ? '' : undefined}>
    {menu.map(good => {
      const count = tray.filter(other => other === good.id).length
      return <div key={good.id} className="cafe-place">
        <button type="button" className="world-button cafe-good" data-good={good.id} disabled={full} aria-label={tr(good.label)} title={tr(good.label)} onClick={() => onPut(good.id)}>
          <Good id={good.id} />
          {count > 0 && <b className="cafe-many">{tr.number(count)}</b>}
        </button>
        {words && <Called text={good.name} about={lines.about(goodLine(good, lines.varietyId))} lines={lines} />}
      </div>
    })}
  </div>
}

/** What something is called: words that open like any others. What they mean is known already, so a pointer that only rests on them gets a
 * glance at it which lies in nobody's way to the picture. */
function Called({ text, about: { meaning, romanized, segments }, lines: { language, help } }: { text: string; about: About; lines: Lines }) {
  const notes = useMemo((): GlossSegment[] => segments.length > 0 ? segments : [{ start: 0, end: text.length, kind: 'gloss', gloss: meaning }], [segments, text, meaning])
  return <span className="line-words cafe-called">
    <span className="answer-text" lang={language.languageTag} dir={language.direction}><SavedGlossText text={text} segments={notes} glance showAids={false} /></span>
    {help.shown.sounds && romanized && <small dir="auto">{romanized}</small>}
  </span>
}
