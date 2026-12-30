import { useState, type ReactNode } from 'react'
import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { VoiceSpeed } from '../../../components/controls/VoiceSpeed'
import { useI18n } from '../../../components/localization/i18n'
import type { VoiceMode } from '../../../components/media/VoicePanel'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { GymLength, GymPolicy } from '../../../generated/contracts'
import { useSettingsStore } from '../../../state/settings/settings'
import { PAUSES, type Choices, type Pause } from './choices'
import type { Load } from './load'

/** One thing that can be chosen: what it is, and everything it can be. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string, string?])[]; onChange: (value: T) => void }) {
  return <div className="gym-choice"><span>{label}</span><SegmentedChoice label={label} value={value} options={options} onChange={onChange} /></div>
}

/** How long a take waits before it ends by itself, or that it waits for a press. */
export function PauseChoice({ choices: { pause, onPause, mode, onMode } }: { choices: Choices }) {
  const tr = useI18n()
  const seconds = (count: string) => tr.number(Number(count), { style: 'unit', unit: 'second', unitDisplay: 'narrow' })
  return <Choice<Pause | 'press'> label={tr('Thinking time')} value={mode === 'auto' ? pause : 'press'}
    options={[...PAUSES.map(count => [count, seconds(count)] as const), ['press', tr('I press')]]}
    onChange={chosen => { if (chosen === 'press') onMode(mode === 'hold' ? 'hold' : 'tap' satisfies VoiceMode); else { onPause(chosen); onMode('auto') } }} />
}

/** How fast voices speak in this language, here and everywhere else. */
export function SpeedChoice({ languageId }: { languageId: string }) {
  const tr = useI18n()
  const { settings, savingPreference, setVoiceSpeed } = useSettingsStore()
  return <VoiceSpeed className="world-button gym-speed" label={tr('Voice speed')} speed={voiceSpeed(settings, languageId)} disabled={savingPreference || !settings} onChange={next => void setVoiceSpeed(languageId, next)} />
}

/** What can be changed while a round goes on, among the settings of the recorder. */
export function DuringChoices({ choices, languageId }: { choices: Choices; languageId: string }) {
  const tr = useI18n()
  return <div className="gym-choices"><PauseChoice choices={choices} /><div className="gym-choice"><span>{tr('Voice speed')}</span><SpeedChoice languageId={languageId} /></div></div>
}

/** Everything that can be chosen for the bar. What is rarely changed waits behind one press. */
export function BarChoices({ choices, policy, languageId }: { choices: Choices; policy: GymPolicy; languageId: string }) {
  const tr = useI18n()
  const [more, setMore] = useState(false)
  const lengths: Record<GymLength, string> = { short: tr('Short'), middle: tr('Middle'), long: tr('Long'), any: tr('Any') }
  return <div className="gym-choices">
    <Choice<Load> label={tr('Difficulty')} value={choices.load} onChange={choices.onLoad}
      options={[['easy', tr('Easy'), tr('Hardly anything covered')], ['normal', tr('Normal'), tr('More covered each time')], ['hard', tr('Hard'), tr('From memory')]]} />
    <PauseChoice choices={choices} />
    <Choice label={tr('Lines')} value={String(choices.lines)} onChange={choices.onLines} options={policy.lines_to_choose.map(count => [String(count), tr.number(count)] as const)} />
    <Choice<GymLength> label={tr('Length')} value={choices.length} onChange={choices.onLength} options={(['short', 'middle', 'long', 'any'] as const).map(length => {
      const [least, most] = length === 'any' ? [policy.lengths.short[0], policy.lengths.long[1]] : policy.lengths[length]
      return [length, lengths[length], tr('{least} to {most} words', { least, most })] as const
    })} />
    {more ? <More choices={choices} languageId={languageId} /> : <button type="button" className="world-link gym-more" onClick={() => setMore(true)}>{tr('More')}</button>}
  </div>
}

function More({ choices, languageId }: { choices: Choices; languageId: string }): ReactNode {
  const tr = useI18n()
  return <>
    <Choice label={tr('Hear all lines first')} value={choices.first} onChange={choices.onFirst} options={[['heard', tr('Yes')], ['unheard', tr('No')]]} />
    <Choice label={tr('Next line')} value={choices.onward} onChange={choices.onOnward} options={[['press', tr('I press')], ['itself', tr('By itself')]]} />
    <div className="gym-choice"><span>{tr('Voice speed')}</span><SpeedChoice languageId={languageId} /></div>
  </>
}
