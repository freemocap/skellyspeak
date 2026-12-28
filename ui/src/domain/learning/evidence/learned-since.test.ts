import { expect, it } from 'vitest'
import type { ConversationSnapshot } from '../../../generated/contracts'
import type { Disposition, InspectionSnapshot } from '../../../generated/graph-contracts'
import { learnedSince } from './learned-since'

const OPERATIONS = {
  prompt: '1:conversation.validate-context',
  answer: '1:conversation.generate-prose',
  words: '1:reading.gloss',
  judged: '1:learning.assess-message',
  quoted: '1:learning.attribute-skills',
}
type Steps = Partial<Record<keyof typeof OPERATIONS, Disposition>>
type Seen = Pick<ConversationSnapshot, 'conversationId' | 'turns' | 'revision' | 'contentRevision'>

/** A conversation with one message, after so many steps. */
function after(step: number, state: string, steps: Steps, turn: { id?: string; replacedBy?: string } = {}): Seen {
  const nodes = Object.fromEntries(Object.entries(OPERATIONS).map(([node, operation]) => [node, { operation }]))
  const nativeGraph = { revision: String(step), artifact: { definition: { nodes } }, nodes: { ...Object.fromEntries(Object.keys(OPERATIONS).map(node => [node, 'Waiting'])), ...steps } }
  return {
    conversationId: 'chat', revision: 100 + step, contentRevision: String(1000 + step),
    turns: [{ id: 'turn', state, replacedBy: null, ...turn, nativeGraph: nativeGraph as unknown as InspectionSnapshot }] as ConversationSnapshot['turns'],
  }
}

/** How a message goes, as the conversation shows it. */
const message = ([
  ['pending', {}],
  ['pending', { prompt: 'Running' }],
  ['pending', { prompt: 'Adopted', judged: 'Ready' }],
  ['pending', { prompt: 'Adopted', judged: 'Running', words: 'Ready', answer: 'Ready' }],
  ['pending', { prompt: 'Adopted', judged: 'Running', words: 'Running', answer: 'Running' }],
  ['pending', { prompt: 'Adopted', judged: 'Available', words: 'Running', answer: 'Running' }],
  ['pending', { prompt: 'Adopted', judged: 'Adopted', words: 'Available', answer: 'Running' }],
  ['pending', { prompt: 'Adopted', judged: 'Adopted', words: 'Adopted', answer: 'Running', quoted: 'Ready' }],
  ['pending', { prompt: 'Adopted', judged: 'Adopted', words: 'Adopted', answer: 'Running', quoted: 'Running' }],
  ['pending', { prompt: 'Adopted', judged: 'Adopted', words: 'Adopted', answer: 'Running', quoted: 'Adopted' }],
  ['pending', { prompt: 'Adopted', judged: 'Adopted', words: 'Adopted', answer: 'Available', quoted: 'Adopted' }],
  ['succeeded', { prompt: 'Adopted', judged: 'Adopted', words: 'Adopted', answer: 'Adopted', quoted: 'Adopted' }],
] as Array<[string, Steps]>).map(([state, steps], step) => after(step, state, steps))
const settled = message.at(-1)!

it('knows what is learned from a message among everything else that is done about it', () => {
  // What it was judged to show, the words that show it, and its end. A message on its way says nothing yet.
  expect(message.flatMap((now, at) => learnedSince(message[at - 1] ?? null, now) ? [at] : [])).toEqual([6, 9, 11])
  const said = after(12, 'pending', {}, { id: 'next' })
  expect(learnedSince(settled, { ...said, turns: [...said.turns, ...settled.turns] })).toBe(false)
})

it('learns nothing from a recording that is being written down', () => {
  const heard = (step: number, state: string) => ({ ...settled, revision: settled.revision + step, contentRevision: String(5000 + step),
    transcriptionAttempts: [{ id: 'take', state }] as ConversationSnapshot['transcriptionAttempts'] })
  expect(learnedSince({ ...settled, transcriptionAttempts: [] }, heard(1, 'running'))).toBe(false)
  expect(learnedSince(heard(1, 'running'), heard(2, 'succeeded'))).toBe(false)
  expect(learnedSince(heard(2, 'succeeded'), heard(3, 'succeeded'))).toBe(true)
})

it('learns nothing from opening a conversation, unless the one before it was not done', () => {
  const other = { ...settled, conversationId: 'other', revision: settled.revision + 1 }
  expect(learnedSince(null, settled)).toBe(false)
  expect(learnedSince(settled, other)).toBe(false)
  expect(learnedSince(message[4], other)).toBe(true)
})

it('says so when something that has failed is tried again', () => {
  const failed = after(1, 'succeeded', { judged: 'Failed' }), again = after(2, 'succeeded', { judged: 'Running' })
  expect(learnedSince(failed, again)).toBe(true)
  expect(learnedSince(again, after(3, 'succeeded', { judged: 'Adopted' }))).toBe(true)
})

it('says so when a message is put differently, or taken away, or another conversation is on screen', () => {
  const nodes = { judged: 'Adopted' } as const, said = after(1, 'succeeded', nodes)
  expect(learnedSince(said, after(1, 'succeeded', nodes, { replacedBy: 'better' }))).toBe(true)
  expect(learnedSince(said, { ...said, turns: [] })).toBe(true)
  expect(learnedSince(said, { ...said, conversationId: 'other' })).toBe(true)
  expect(learnedSince(said, said)).toBe(false)
})

it('takes whatever this conversation has not done itself for something that another one may have found out', () => {
  const elsewhere = { ...settled, revision: settled.revision + 1, contentRevision: '5000' }
  expect(learnedSince(settled, elsewhere)).toBe(true)
  // Walking from one conversation to another changes nothing that is known, and neither does what is not finished yet.
  expect(learnedSince(settled, { ...settled, revision: settled.revision + 1 })).toBe(false)
  expect(learnedSince(settled, { ...settled, contentRevision: '5000' })).toBe(false)
})

it('reads turns of which nothing is known any more', () => {
  const turns = [{ id: 'old', state: 'succeeded', replacedBy: null }] as ConversationSnapshot['turns']
  expect(learnedSince({ ...settled, turns }, { ...settled, turns })).toBe(false)
})
