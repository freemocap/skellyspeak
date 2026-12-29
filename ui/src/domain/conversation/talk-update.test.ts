import { expect, it } from 'vitest'
import type { ConversationSnapshot, TalkUpdate } from '../../generated/contracts'
import { followTalk, type Definitions } from './talk-update'

const update = (value: Partial<TalkUpdate>): TalkUpdate => ({ known: 'next', since: 'before', revision: 2, fields: {}, gone: [], lists: {}, definitions: {}, ...value })
const graph = { nodes: { reply: {} } } as unknown as TalkUpdate['definitions'][string]
const turn = (id: string, state: string) => ({ id, state, nativeGraph: { artifact_id: 'g1', artifact: 'in definitions' } })

function first(definitions: Definitions): ConversationSnapshot {
  return followTalk(null, update({ since: null, revision: 1, fields: { sessionId: 's', hasOlder: false, phraseSeed: 'seed' }, definitions: { g1: graph }, lists: {
    messages: { order: ['m1', 'm2'], changed: { m1: { id: 'm1', text: 'Hola' }, m2: { id: 'm2', text: '¿Qué tal?' } } },
    turns: { order: ['t1'], changed: { t1: turn('t1', 'completed') } },
    revisionSuffixCounts: { order: ['t1'], changed: { t1: { turnId: 't1', count: 1 } } },
  } }), definitions)
}

it('puts a talk together, with the graph of each turn', () => {
  const talk = first(new Map())
  expect(talk).toMatchObject({ revision: 1, sessionId: 's', messages: [{ id: 'm1' }, { id: 'm2' }], revisionSuffixCounts: [{ turnId: 't1', count: 1 }] })
  expect(talk.turns[0]!.nativeGraph!.artifact).toBe(graph)
})

it('keeps everything that has not changed as it is, and takes what is new', () => {
  const definitions: Definitions = new Map(), before = first(definitions)
  const after = followTalk(before, update({ fields: { hasOlder: true }, gone: ['phraseSeed'], lists: {
    messages: { order: ['m2', 'm3'], changed: { m3: { id: 'm3', text: 'Bien' } } },
    turns: { order: ['t2', 't1'], changed: { t2: turn('t2', 'pending') } },
  } }), definitions)
  expect(after.messages.map(message => message.id)).toEqual(['m2', 'm3'])
  expect(after.messages[0]).toBe(before.messages[1])
  expect(after.turns[1]).toBe(before.turns[0])
  expect(after.turns[0]!.nativeGraph!.artifact).toBe(graph)
  expect(after.revisionSuffixCounts).toBe(before.revisionSuffixCounts)
  expect(after).toMatchObject({ revision: 2, hasOlder: true, sessionId: 's' })
  expect('phraseSeed' in after).toBe(false)
  expect(before).toMatchObject({ revision: 1, hasOlder: false, phraseSeed: 'seed' })
})

it('says so instead of showing half a talk', () => {
  const definitions: Definitions = new Map(), before = first(definitions)
  expect(() => followTalk(null, update({}), definitions)).toThrow('not known here')
  expect(() => followTalk(before, update({ lists: { messages: { order: ['m9'], changed: {} } } }), definitions)).toThrow('missing in the messages')
  expect(() => followTalk(before, update({ lists: { turns: { order: ['t1'], changed: { t1: { ...turn('t1', 'x'), nativeGraph: { artifact_id: 'g9' } } } } } }), definitions)).toThrow('graph of a turn')
})
