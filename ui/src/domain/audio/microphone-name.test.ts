import { expect, it } from 'vitest'
import { connectedAs } from './microphone-name'

const desk = ['Microphone (2- USB Camera)', 'Microphone (5- USB Camera)', 'Microphone (2- Yeti X)', 'Digital Audio Interface (2- Cam Link 4K)'].map(id => ({ id }))

// The same cases as in native/src/speech/recording/audio.rs, which opens the device.
it.each([
  ['Microphone (Yeti X)', 'Microphone (2- Yeti X)'],
  ['Microphone (2- Yeti X)', 'Microphone (2- Yeti X)'],
  ['Microphone (3- Yeti X)', 'Microphone (2- Yeti X)'],
  ['Digital Audio Interface (Cam Link 4K)', 'Digital Audio Interface (2- Cam Link 4K)'],
  ['Microphone (USB Camera)', undefined],
  ['Microphone (5- USB Camera)', 'Microphone (5- USB Camera)'],
  ['Microphone (Yeti)', undefined],
  ['Yeti X', undefined],
])('takes %s for %s', (saved, found) => {
  expect(connectedAs(saved, desk)?.id).toBe(found)
})
