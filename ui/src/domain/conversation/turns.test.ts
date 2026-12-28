import { describe,expect,it } from 'vitest'
import { latestAnswered } from './turns'
import type { GuidedTurnResult,Scaffolds,StoredTurn } from '../../types'

const scaffolds = (over: Partial<Scaffolds> = {}): Scaffolds => ({
  replies: [],
  frames: [],
  starters: [],
  ...over,
})

const answer = (reply: string, s: Scaffolds = scaffolds()): GuidedTurnResult => ({
  reply,
  translation: null,
  tokens: [],
  user_tokens: [],
  user_translation: null,
  mechanics: [],
  scaffolds: s,
  errors: [],
})

const turn = (id: number, user: string | null, reply: string | null, s?: Scaffolds): StoredTurn => ({
  id,
  user,
  assistant: reply === null ? null : answer(reply, s),
  analysisState: reply === null ? null : 'done',
})


describe('latestAnswered', () => {
  it('finds the newest turn that has a reply', () => {
    const turns = [turn(1, 'a', 'A'), turn(2, 'b', 'B'), turn(3, 'c', null)]
    expect(latestAnswered(turns)?.id).toBe(2)
  })

  it('is null when nothing has been answered', () => {
    expect(latestAnswered([])).toBeNull()
    expect(latestAnswered([turn(1, 'a', null)])).toBeNull()
  })

  it('does not disturb the conversation it scans', () => {
    const turns = [turn(1, 'a', 'A'), turn(2, 'b', 'B')]
    const before = turns.map((t) => t.id)
    latestAnswered(turns)
    expect(turns.map((t) => t.id)).toEqual(before)
  })
})

