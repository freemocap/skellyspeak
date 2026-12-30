import { expect, it } from 'vitest'
import { createEar } from './ear'

const FRAME = 0.01
/** So many seconds of so many decibels, one after the other, in pictures of a hundredth of a second. */
function heard(...parts: [seconds: number, db: number][]) {
  const loud = parts.flatMap(([seconds, db]) => Array.from({ length: Math.round(seconds / FRAME) }, () => db))
  return { frameStartSeconds: loud.map((_, nth) => nth * FRAME), bins: loud.map(db => [db - 20, db, null]) }
}

it('counts what has been said, once it is over', () => {
  const sound = heard([0.5, -62], [0.4, -20], [0.3, -60], [0.6, -25], [0.3, -61])
  expect(createEar(0.2).hear(sound)).toBe(2)
  // It is not over yet.
  const ear = createEar(0.2)
  expect(ear.hear(heard([0.5, -62], [0.4, -20], [0.1, -60]))).toBe(0)
  expect(ear.speaking).toBe(true)
})

it('hears only what is new, however often it is told the same', () => {
  const sound = heard([0.5, -62], [0.4, -20], [0.3, -60], [0.6, -25], [0.3, -61]), ear = createEar(0.2)
  for (let upTo = 7; upTo <= sound.bins.length + 7; upTo += 7) ear.hear({ frameStartSeconds: sound.frameStartSeconds.slice(0, upTo), bins: sound.bins.slice(0, upTo) })
  expect(ear.hear(sound)).toBe(2)
})

it('waits as long as it is told to between two words that belong together', () => {
  const phrase = heard([0.4, -62], [0.3, -20], [0.22, -60], [0.3, -20], [0.6, -60])
  expect(createEar(0.15).hear(phrase)).toBe(2)
  expect(createEar(0.4).hear(phrase)).toBe(1)
})

it('takes no click for a word, and goes by the room it is in', () => {
  expect(createEar(0.2).hear(heard([0.5, -62], [0.03, -10], [0.5, -62]))).toBe(0)
  // A fan is no voice, and somebody who speaks over it is.
  expect(createEar(0.2).hear(heard([1, -35], [0.4, -12], [0.5, -35], [0.4, -14], [0.4, -36]))).toBe(2)
})

it('hears a word that has begun before the microphone was on', () => {
  expect(createEar(0.2).hear(heard([0.4, -20], [0.4, -62], [0.4, -20], [0.4, -61]))).toBe(2)
})

it('takes no breath for a word where the microphone sends nothing at all in pauses', () => {
  // This is how a real one behaves that takes the noise out by itself: a voice fades within a moment, and after that there is nothing.
  const ear = createEar(0.2)
  expect(ear.hear(heard([0.3, -100], [0.3, -72], [0.4, -28], [0.1, -66], [0.3, -85], [0.5, -100], [0.2, -70], [0.3, -100]))).toBe(1)
  expect(ear.speaking).toBe(false)
})

it('knows a pause by how loud somebody has been just before', () => {
  // The room is louder than it was in the beginning, and still far quieter than the voice.
  expect(createEar(0.2).hear(heard([0.5, -75], [0.4, -20], [0.4, -56], [0.4, -21], [0.4, -55]))).toBe(2)
})

it('does not count what the app itself lets be heard, and hears a word that begins in the middle of it', () => {
  // A dry sound is in several pictures one after the other, each of which takes in what is around it.
  expect(createEar(0.2).hear(heard([0.5, -62], [0.4, -20], [0.3, -60], [0.12, -30], [0.4, -61], [0.4, -20], [0.3, -61]))).toBe(2)
  expect(createEar(0.2).hear(heard([0.5, -62], [0.12, -30], [0.3, -20], [0.3, -61]))).toBe(1)
})

it('is not taken in by a room that is louder once somebody has spoken', () => {
  // A device that makes a quiet room quieter than it is lets more of it through after a voice.
  const word: [number, number][] = [[0.5, -20], [0.7, -53]], ear = createEar(0.2)
  expect(ear.hear(heard([2, -60], ...word, ...word, ...word, ...word))).toBe(4)
  expect(ear.speaking).toBe(false)
})
