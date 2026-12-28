import type { Settings } from '../../types'

/** How fast speech can be played; at 1 it sounds as it was spoken. */
const STEPS = [0.5, 0.65, 0.8, 1, 1.2, 1.5]

/** What there is to choose from, together with what is chosen now. */
export const voiceSpeeds = (now: number): number[] => [...new Set([...STEPS, now])].sort((a, b) => a - b)

/** How fast to play `language`, which is the one being learned if nobody says otherwise. Without a speed of its
 * own it plays at the one for every other language. */
export function voiceSpeed(settings: Pick<Settings, 'tts_rate' | 'voice_speeds' | 'target_language'> | null | undefined, language: string | null | undefined = settings?.target_language): number {
  return (language ? settings?.voice_speeds?.[language] : undefined) ?? settings?.tts_rate ?? 1
}
