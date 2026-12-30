import { useState } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import type { GymKind, GymPick } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { gloveOf } from '../art/boxing'
import { PixelArt } from '../PixelArt'
import type { Choices } from './choices'
import { Choice, PauseChoice, SpeedChoice } from './GymChoices'
import type { usePicks } from './useBout'

type Meaning = (line: GymPick) => string | null

/** What each punch is called, on the numbers one to six. */
export const PUNCHES = ['Jab', 'Cross', 'Left hook', 'Right hook', 'Left uppercut', 'Right uppercut'] as const

export function KindChoice({ choices }: { choices: Choices }) {
  const tr = useI18n()
  return <Choice<GymKind> label={tr('Practice')} value={choices.kind} onChange={choices.onKind} options={[['words', tr('Words')], ['phrases', tr('Phrases')], ['sentences', tr('Sentences')]]} />
}

/** What is on the six punches, and everything else it could be. A press on a line says it, and one on its key puts another one
 * there. */
export function SixPicks({ deck, language, meaning, onSay }: { deck: ReturnType<typeof usePicks>; language: LanguageInfo; meaning: Meaning; onSay: (line: GymPick) => void }) {
  const tr = useI18n()
  const [changing, setChanging] = useState<number | null>(null)
  const { picks, picked } = deck
  const speech = { lang: language.languageTag, dir: language.direction }
  if (deck.trouble) return <ErrorNotice error={deck.trouble.error} dismissible={false} onRetry={async () => deck.trouble!.retry()}>{errorMessage(deck.trouble.error)}</ErrorNotice>
  if (!picks) return <p className="world-note" role="status">{tr('Loading…')}</p>
  return <div className="gym-corner">
    <ol>{picked.map((pick, place) => { const line = picks[pick]; return <li key={place} data-changing={changing === place ? '' : undefined}>
      <button type="button" className="gym-pick" title={tr('Hear it')} onClick={() => onSay(line)}>
        <b>{tr.number(place + 1)}</b><PixelArt art={gloveOf((place + 1) as 1 | 2 | 3 | 4 | 5 | 6)} />
        <span {...speech}>{line.text}</span><small dir="auto">{meaning(line) ?? ' '}</small>
      </button>
      <button type="button" className="world-button icon gym-change" aria-pressed={changing === place} aria-label={tr('Change {number}, {punch}', { number: place + 1, punch: tr(PUNCHES[place]) })} title={tr('Change')} onClick={() => setChanging(changing === place ? null : place)}><ToolbarIcon name="reload" size={14} /></button>
    </li> })}</ol>
    {changing !== null && <ul className="gym-others" aria-label={tr('Instead')}>{picks.flatMap((line, nth) => picked.includes(nth) ? [] : [<li key={nth}>
      <button type="button" className="world-button" {...speech} title={meaning(line) ?? undefined} onClick={() => { deck.swap(changing, nth); setChanging(null) }}>{line.text}</button></li>])}</ul>}
    {picks.length > picked.length && <button type="button" className="world-link" onClick={deck.deal}>{tr('Six others')}</button>}
  </div>
}

export function BagChoices({ choices, languageId }: { choices: Choices; languageId: string }) {
  const tr = useI18n()
  return <div className="gym-choices">
    <PauseChoice choices={choices} />
    <Choice label={tr('While boxing')} value={choices.face} onChange={choices.onFace} options={[['lines', tr('Lines and numbers')], ['numbers', tr('Numbers only'), tr('From memory')]]} />
    <div className="gym-choice"><span>{tr('Voice speed')}</span><SpeedChoice languageId={languageId} /></div>
  </div>
}
