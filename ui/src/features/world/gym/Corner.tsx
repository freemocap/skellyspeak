import { useState } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { GymKind, GymPick, GymPolicy } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { gloveOf } from '../art/boxing'
import { LineList } from '../lines/LineList'
import type { AboutOf } from '../lines/useAbout'
import { PixelArt } from '../PixelArt'
import type { Choices } from './choices'
import { Choice, MoreKey, PauseChoice, SpeedChoice } from './GymChoices'
import type { usePicks } from './useBout'

/** What each punch is called, on the numbers one to six. */
export const PUNCHES = ['Jab', 'Cross', 'Left hook', 'Right hook', 'Left uppercut', 'Right uppercut'] as const

export function KindChoice({ choices }: { choices: Choices }) {
  const tr = useI18n()
  return <Choice<GymKind> label={tr('Practice')} value={choices.kind} onChange={choices.onKind} options={[['mixed', tr('Mixed')], ['words', tr('Words')], ['phrases', tr('Phrases')], ['sentences', tr('Sentences')]]} />
}

/** What comes up first at either bag. Where the same six stay for all of a bout, each of them can be changed for something else. */
export function FirstUp({ deck, many, close, language, about, shown, voice, changes = false }: {
  deck: ReturnType<typeof usePicks>
  /** So many of them are there to see. */
  many: number
  /** They stand one beside the other. */
  close?: boolean
  language: LanguageInfo
  about: AboutOf
  shown: Shown
  voice: (line: GymPick) => MessagePlay
  /** Each of them is on a punch, and can be changed. */
  changes?: boolean
}) {
  const tr = useI18n()
  const [changing, setChanging] = useState<number | null>(null)
  const { picks, picked } = deck
  if (deck.trouble) return <ErrorNotice error={deck.trouble.error} dismissible={false} onRetry={async () => deck.trouble!.retry()}>{errorMessage(deck.trouble.error)}</ErrorNotice>
  if (!picks) return <p className="world-note" role="status">{tr('Loading…')}</p>
  const lines = picked.slice(0, many).map(pick => picks[pick])
  return <div className="gym-corner">
    <LineList label={tr('First up')} lines={lines} about={about} shown={shown} language={language} voice={voice} close={close}
      lead={changes ? (_, place) => <><b className="punch-number">{tr.number(place + 1)}</b><PixelArt art={gloveOf((place + 1) as 1 | 2 | 3 | 4 | 5 | 6)} /></> : undefined}>
      {changes ? (_, place) => <button type="button" className="world-button icon gym-change" aria-pressed={changing === place} aria-label={tr('Change {number}, {punch}', { number: place + 1, punch: tr(PUNCHES[place]) })} title={tr('Change')} onClick={() => setChanging(changing === place ? null : place)}><ToolbarIcon name="reload" size={14} /></button> : undefined}
    </LineList>
    {changing !== null && <LineList label={tr('Instead')} lines={picks.filter((_, nth) => !picked.includes(nth))} about={about} shown={shown} language={language} voice={voice}>
      {line => <button type="button" className="world-button gym-take" onClick={() => { deck.swap(changing, picks.indexOf(line)); setChanging(null) }}>{tr('Take it')}</button>}
    </LineList>}
    {picks.length > lines.length && <button type="button" className="world-link" onClick={deck.deal}>{tr('Others')}</button>}
  </div>
}

export function BagChoices({ choices, policy, languageId }: { choices: Choices; policy: GymPolicy; languageId: string }) {
  const tr = useI18n()
  const [more, setMore] = useState(false)
  return <>
    <KindChoice choices={choices} />
    <Choice label={tr('Lines')} value={choices.hands} onChange={choices.onHands} options={[['change', tr('Keep changing')], ['same', tr('Same six')]]} />
    {more && <>
      <Choice label={tr('Combinations')} value={String(choices.combos)} onChange={choices.onCombos} options={policy.bag.combos_to_choose.map(many => [String(many), tr.number(many)] as const)} />
      <PauseChoice choices={choices} />
      <Choice label={tr('While boxing')} value={choices.face} onChange={choices.onFace} options={[['lines', tr('Lines and numbers')], ['numbers', tr('Numbers only'), tr('From memory')]]} />
      <div className="gym-choice"><span>{tr('Voice speed')}</span><SpeedChoice languageId={languageId} /></div>
    </>}
    <MoreKey open={more} onOpen={setMore} />
  </>
}
