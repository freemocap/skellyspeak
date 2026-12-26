import { describe, expect, it } from 'vitest'
import { chosen, offering, waysHere, type KeptWays } from './answer-ways'

const NOTHING: KeptWays = { used: [], hidden: [] }

describe('the ways to answer', () => {
  it('begins with saying it, and one press away is writing', () => {
    expect(waysHere(NOTHING, 'heard')).toEqual({ way: 'said', other: 'typed', offered: ['said', 'typed', 'built', 'picked'], closed: null })
  })

  it('goes back and forth between saying it and the quiet way used last', () => {
    const picking = chosen('picked', NOTHING)
    expect(waysHere(picking, 'heard')).toMatchObject({ way: 'picked', other: 'said' })
    expect(waysHere(chosen('said', picking), 'heard')).toMatchObject({ way: 'said', other: 'picked' })
    // From one quiet way to another nothing is lost.
    expect(chosen('built', chosen('said', picking)).used).toEqual(['built', 'said', 'picked'])
  })

  it('stays among the quiet ways where nobody can hear, and says why', () => {
    expect(waysHere(NOTHING, 'no-microphone')).toMatchObject({ way: 'typed', other: 'built', closed: 'no-microphone' })
    const speaker = chosen('said', chosen('picked', NOTHING))
    expect(waysHere(speaker, 'not-heard')).toMatchObject({ way: 'picked', other: 'typed', closed: 'not-heard' })
    // As soon as somebody hears it again, it is as it was.
    expect(waysHere(speaker, 'heard').way).toBe('said')
  })

  it('does not begin with a microphone that mostly mishears, but lets it be chosen', () => {
    expect(waysHere(NOTHING, 'misheard')).toMatchObject({ way: 'typed', other: 'said', closed: null })
    expect(waysHere(chosen('said', NOTHING), 'misheard').way).toBe('said')
  })

  it('offers only what is wanted, and always something', () => {
    const two = offering('built', false, offering('picked', false, NOTHING))
    expect(waysHere(two, 'heard')).toMatchObject({ way: 'said', other: 'typed', offered: ['said', 'typed'] })
    const one = offering('typed', false, two)
    expect(waysHere(one, 'heard')).toMatchObject({ way: 'said', other: null, offered: ['said'] })
    expect(offering('said', false, one)).toBe(one)
    expect(waysHere(one, 'no-microphone')).toMatchObject({ way: 'typed', other: null })
    expect(offering('typed', true, one).hidden).toEqual(['built', 'picked'])
    // The way in use is taken away: the one before it takes its place.
    expect(waysHere(offering('picked', false, chosen('picked', chosen('built', NOTHING))), 'heard').way).toBe('built')
  })
})
