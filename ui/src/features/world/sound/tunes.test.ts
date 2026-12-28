import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { lengthOf, notesOf, pitchOf, thirdBelow } from '../../../platform/audio/world/tune'
import { TUNES, tuneAt } from './tunes'

const { regions, open_languages: open } = worldCatalog.regions

it('has music for every village that can be settled in', () => {
  for (const region of regions) if (open.includes(region.default_language)) expect(TUNES, region.id).toHaveProperty(region.id)
})

it('plays what was written for the nearest place wherever there is nothing of its own', () => {
  const at = (lat: number, lon: number, id = 'somewhere') => tuneAt({ lat, lon }, id, regions)
  expect(at(48.14, 11.58)).toBe(TUNES['bavaria-alpine'])
  expect(at(55.75, 37.62)).toBe(TUNES['volga-town'])
  expect(at(-22.9, -43.2)).toBe(TUNES['bahia-bay'])
  // Its own comes first, wherever it lies.
  expect(at(0, 0, 'jaipur-bazaar')).toBe(TUNES['jaipur-bazaar'])
  // No two places with music of their own share a piece.
  expect(new Set(Object.values(TUNES)).size).toBe(Object.keys(TUNES).length)
})

describe.each(Object.entries(TUNES))('the music of %s', (_, tune) => {
  it('fills every bar exactly, within what its instruments can play', () => {
    expect(tune.drums).toHaveLength(tune.steps)
    expect(tune.melody.length % tune.chords.length).toBe(0)
    for (const [index, bar] of tune.melody.entries()) {
      expect(lengthOf(bar), `bar ${index + 1}: ${bar}`).toBe(tune.steps)
      for (const { pitch } of notesOf(bar, tune.tuning)) { expect(pitch).toBeGreaterThanOrEqual(pitchOf('C4')); expect(pitch).toBeLessThanOrEqual(pitchOf('C6')) }
    }
    for (const [step, part] of tune.picking) { expect(step).toBeLessThan(tune.steps); expect(part).toBeLessThan(Math.max(...tune.chords.map(chord => chord.length))) }
    for (const [lowest, ...others] of tune.chords) for (const note of others) expect(pitchOf(note)).toBeGreaterThan(pitchOf(lowest))
  })

  it('never has the melody start a bar against its chord', () => {
    for (const [index, bar] of tune.melody.entries()) {
      const [first] = notesOf(bar, tune.tuning)
      if (!first || first.at > 0) continue
      for (const note of tune.chords[index % tune.chords.length].slice(1)) {
        // A semitone apart, right beside each other, is the one thing that sounds like a mistake.
        const apart = Math.abs(first.pitch - pitchOf(note, tune.tuning))
        expect(apart > 0.6 && apart < 1.4, `bar ${index + 1}: ${bar} over ${note}`).toBe(false)
      }
    }
  })
})

it('plays the note between E flat and E that the hills are tuned to', () => {
  const [, second] = notesOf(TUNES['levant-hills'].melody[0], TUNES['levant-hills'].tuning)
  expect(second.pitch).toBe(pitchOf('E4') - 0.5)
})

it('leads a second voice two steps below, along the scale', () => {
  const scale = ['G', 'A', 'B', 'C', 'D', 'E', 'F#']
  for (const [upper, lower] of [['B4', 'G4'], ['D5', 'B4'], ['C5', 'A4'], ['G5', 'E5'], ['F#5', 'D5'], ['C4', 'A3']]) expect(thirdBelow(pitchOf(upper), scale), upper).toBe(pitchOf(lower))
})
