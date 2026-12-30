import { useState, type ReactNode } from 'react'
import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { VoiceSpeed } from '../../../components/controls/VoiceSpeed'
import { useI18n } from '../../../components/localization/i18n'
import type { VoiceMode } from '../../../components/media/VoicePanel'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { GymLength, GymPolicy } from '../../../generated/contracts'
import { useSettingsStore } from '../../../state/settings/settings'
import { Difficulty } from '../lines/Difficulty'
import { PAUSES, type Choices, type Pause } from './choices'
import type { Load } from './load'
import type { Room } from './room'

/** One thing that can be chosen: what it is, and everything it can be. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string, string?])[]; onChange: (value: T) => void }) {
  return <div className="gym-choice"><span>{label}</span><SegmentedChoice label={label} value={value} options={options} onChange={onChange} /></div>
}

/** How long a take waits before it ends by itself, or that it waits for a press. */
export function PauseChoice({ choices: { pause, onPause, mode, onMode } }: { choices: Choices }) {
  const tr = useI18n()
  const seconds = (count: string) => tr.number(Number(count), { style: 'unit', unit: 'second', unitDisplay: 'narrow' })
  return <Choice<Pause | 'press'> label={tr('Seconds to think')} value={mode === 'auto' ? pause : 'press'}
    options={[...PAUSES.map(count => [count, tr.number(Number(count)), seconds(count)] as const), ['press', tr('I press')]]}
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
export function BarChoices({ choices, challenge, follows, policy, languageId }: { choices: Choices; challenge: Room['challenge']; /** Where it is by itself. */ follows: number | null; policy: GymPolicy; languageId: string }) {
  const tr = useI18n()
  const [more, setMore] = useState(false)
  const lengths: Record<GymLength, string> = { short: tr('Short'), middle: tr('Middle'), long: tr('Long'), any: tr('Any') }
  return <div className="gym-choices">
    <Difficulty {...challenge} follows={follows} />
    <Choice<Load> label={tr('Covered words')} value={choices.load} onChange={choices.onLoad}
      options={[['easy', tr('Few'), tr('Hardly anything covered')], ['normal', tr('Some'), tr('More covered each time')], ['hard', tr('All'), tr('From memory')]]} />
    <PauseChoice choices={choices} />
    <Choice label={tr('Lines')} value={String(choices.lines)} onChange={choices.onLines} options={policy.lines_to_choose.map(count => [String(count), tr.number(count)] as const)} />
    <Choice<GymLength> label={tr('Length')} value={choices.length} onChange={choices.onLength} options={(['short', 'middle', 'long', 'any'] as const).map(length => {
      const [least, most] = length === 'any' ? [policy.lengths.short[0], policy.lengths.long[1]] : policy.lengths[length]
      return [length, lengths[length], tr('{least} to {most} words', { least, most })] as const
    })} />
    {more && <More choices={choices} languageId={languageId} />}
    <MoreKey open={more} onOpen={setMore} />
  </div>
}

/** Shows what is rarely changed, and puts it away again. */
export function MoreKey({ open, onOpen }: { open: boolean; onOpen: (open: boolean) => void }) {
  const tr = useI18n()
  return <button type="button" className="world-link gym-more" aria-expanded={open} onClick={() => onOpen(!open)}>{tr(open ? 'Less' : 'More')}</button>
}

function More({ choices, languageId }: { choices: Choices; languageId: string }): ReactNode {
  const tr = useI18n()
  return <>
    <Choice label={tr('Hear each line first')} value={choices.first} onChange={choices.onFirst} options={[['heard', tr('Yes')], ['unheard', tr('No')]]} />
    <Choice label={tr('Next line')} value={choices.onward} onChange={choices.onOnward} options={[['itself', tr('By itself')], ['press', tr('I press')]]} />
    <div className="gym-choice"><span>{tr('Voice speed')}</span><SpeedChoice languageId={languageId} /></div>
  </>
}
