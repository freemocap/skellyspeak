import type { VoiceMode } from '../../../components/media/VoicePanel'
import { useStoredChoice } from '../../../components/persistence/useStoredChoice'
import type { GymKind, GymLength, GymPolicy, GymStation } from '../../../generated/contracts'
import { LOADS, type Load } from './load'

/** What somebody has chosen for the gym: how hard it is, how much of it, and how long it waits. It stays on this device, as the
 * sizes of panels do. */

export const STATIONS: readonly GymStation[] = ['bar', 'bag', 'speed_bag']
export const LENGTHS: readonly GymLength[] = ['short', 'middle', 'long', 'any']
export const KINDS: readonly GymKind[] = ['mixed', 'words', 'phrases', 'sentences']
/** Whether there are other lines on the punches every few combinations, or the same six for all of a bout. */
export const HANDS = ['change', 'same'] as const
/** After so many seconds of quiet a take ends by itself. */
export const PAUSES = ['1', '2', '3', '5'] as const
export type Pause = typeof PAUSES[number]
export const MODES: readonly VoiceMode[] = ['auto', 'tap', 'hold']
/** Whether it goes on by itself after there was time to look, or waits for a press. */
export const ONWARDS = ['itself', 'press'] as const
export const HEARD = ['heard', 'unheard'] as const
/** So many seconds there are for each word at the speed bag, before the next one comes anyway. */
export const TIMES = ['2', '3', '5', 'none'] as const
export type Time = typeof TIMES[number]
/** Whether the lines at the bag can be read, or only their numbers. */
export const FACES = ['lines', 'numbers'] as const

/** Any number that somebody can have chosen. Whether it is still offered is up to the policy of today. */
const NUMBERS = Array.from({ length: 60 }, (_, nth) => String(nth + 1))
const inside = (options: readonly number[], usual: number, chosen: string | null) => { const many = Number(chosen); return options.includes(many) ? many : usual }

export function useChoices(policy: GymPolicy) {
  const [station, onStation] = useStoredChoice<GymStation>('skellyspeak_gym_station', STATIONS)
  const [load, onLoad] = useStoredChoice<Load>('skellyspeak_gym_load', LOADS)
  const [pause, onPause] = useStoredChoice<Pause>('skellyspeak_gym_pause', PAUSES)
  const [mode, onMode] = useStoredChoice<VoiceMode>('skellyspeak_gym_microphone', MODES)
  const [length, onLength] = useStoredChoice<GymLength>('skellyspeak_gym_length', LENGTHS)
  const [lines, onLines] = useStoredChoice('skellyspeak_gym_lines', NUMBERS)
  const [onward, onOnward] = useStoredChoice('skellyspeak_gym_onward', ONWARDS)
  const [first, onFirst] = useStoredChoice('skellyspeak_gym_first', HEARD)
  const [kind, onKind] = useStoredChoice<GymKind>('skellyspeak_gym_kind', KINDS)
  const [words, onWords] = useStoredChoice('skellyspeak_gym_words', NUMBERS)
  const [face, onFace] = useStoredChoice('skellyspeak_gym_face', FACES)
  const [hands, onHands] = useStoredChoice('skellyspeak_gym_hands', HANDS)
  const [combos, onCombos] = useStoredChoice('skellyspeak_gym_combos', NUMBERS)
  const [time, onTime] = useStoredChoice<Time>('skellyspeak_gym_time', TIMES)
  return {
    station: station ?? 'bar', onStation, load: load ?? 'normal', onLoad, pause: pause ?? '2', onPause, mode: mode ?? 'auto', onMode, length: length ?? 'any', onLength,
    lines: inside(policy.lines_to_choose, policy.lines_per_round, lines), onLines, onward: onward ?? 'itself', onOnward, first: first ?? 'heard', onFirst,
    kind: kind ?? 'mixed', onKind, hands: hands ?? 'change', onHands, combos: inside(policy.bag.combos_to_choose, policy.bag.combos, combos), onCombos, words: inside(policy.speed_bag.words_to_choose, policy.speed_bag.words, words), onWords, face: face ?? 'lines', onFace,
    time: time ?? '5', onTime,
  }
}
export type Choices = ReturnType<typeof useChoices>
