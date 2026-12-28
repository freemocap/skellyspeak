import { expect, it } from 'vitest'
import { voiceSpeed, voiceSpeeds } from './voice-speed'

const settings = { target_language: 'french', tts_rate: 1, voice_speeds: { english: 1.5, french: 0.8 } }

it('plays each language at its own speed, and one without a speed at the one for all others', () => {
  expect(voiceSpeed(settings)).toBe(0.8)
  expect(voiceSpeed(settings, 'english')).toBe(1.5)
  expect(voiceSpeed(settings, 'arabic')).toBe(1)
  expect(voiceSpeed({ ...settings, tts_rate: 0.65 }, 'arabic')).toBe(0.65)
  expect(voiceSpeed({ target_language: 'french', tts_rate: 1.2 })).toBe(1.2)
  expect(voiceSpeed(null, 'english')).toBe(1)
})

it('offers the usual steps, and an unusual speed that somebody already has', () => {
  expect(voiceSpeeds(1)).toEqual([0.5, 0.65, 0.8, 1, 1.2, 1.5])
  expect(voiceSpeeds(1.25)).toEqual([0.5, 0.65, 0.8, 1, 1.2, 1.25, 1.5])
})
