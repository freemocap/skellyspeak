import { expect, it } from 'vitest'
import type { ConversationSnapshot } from '../../../generated/contracts'
import type { Disposition, InspectionSnapshot } from '../../../generated/graph-contracts'
import { evidenceSources } from './evidence-sources'

const OPERATIONS = {
  prompt: '1:conversation.validate-context',
  answer: '1:conversation.generate-prose',
  words: '1:reading.gloss',
  judged: '1:learning.assess-message',
  quoted: '1:learning.attribute-skills',
}
type Steps = Partial<Record<keyof typeof OPERATIONS, Disposition>>

function conversation(state: string, steps: Steps, id = 'turn', replacedBy: string | null = null): Pick<ConversationSnapshot, 'conversationId' | 'turns'> {
  const nodes = Object.fromEntries(Object.entries(OPERATIONS).map(([node, operation]) => [node, { operation }]))
  const nativeGraph = { artifact: { definition: { nodes } }, nodes: { ...Object.fromEntries(Object.keys(OPERATIONS).map(node => [node, 'Waiting'])), ...steps } }
  return { conversationId: 'chat', turns: [{ id, state, replacedBy, nativeGraph: nativeGraph as unknown as InspectionSnapshot }] as ConversationSnapshot['turns'] }
}

/** How a message goes, as the conversation shows it. */
const message: Array<[string, Steps]> = [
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
]

it('changes with what is learned from a message, and not with everything else that is done about it', () => {
  const known = message.map(([state, steps]) => evidenceSources(conversation(state, steps)))
  const changes = known.flatMap((sources, at) => at === 0 || sources !== known[at - 1] ? [at] : [])
  // The message itself, what it was judged to show, the words that show it, and its end.
  expect(changes).toEqual([0, 6, 9, 11])
})

it('changes when something that has failed is tried again', () => {
  const failed = evidenceSources(conversation('succeeded', { judged: 'Failed' }))
  const again = evidenceSources(conversation('assisting', { judged: 'Running' }))
  const done = evidenceSources(conversation('succeeded', { judged: 'Adopted' }))
  expect(new Set([failed, again, done]).size).toBe(3)
})

it('changes when a message is put differently, and with the conversation', () => {
  const said = conversation('succeeded', { judged: 'Adopted' })
  const sources = evidenceSources(said)
  expect(evidenceSources(conversation('succeeded', { judged: 'Adopted' }, 'turn', 'better'))).not.toBe(sources)
  expect(evidenceSources({ ...said, conversationId: 'other' })).not.toBe(sources)
  expect(evidenceSources({ ...said, turns: [] })).not.toBe(sources)
})

it('reads turns of which nothing is known any more', () => {
  const turns = [{ id: 'old', state: 'succeeded', replacedBy: null }] as ConversationSnapshot['turns']
  expect(evidenceSources({ conversationId: 'chat', turns })).toContain('old')
})
