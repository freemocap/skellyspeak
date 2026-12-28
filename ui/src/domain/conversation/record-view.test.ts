import { describe,expect,it } from 'vitest'
import type { ChatMessage,TurnView } from '../../generated/contracts'
import { stepProducts } from './record-view'

const message = (fields: Partial<ChatMessage>): ChatMessage => ({
  coachDecision: null, wordGloss: null, glossState: null, glossError: null, glossOperationId: null, turnId: 't', replacesTurnId: null, replacedBy: null,
  id: 'm', sequence: 1, role: 'user', text: 'hola', createdAt: '2026-10-11T14:41:02Z', translation: null, translationState: null, ...fields,
})
const turn = { id: 't', state: 'succeeded', route: 'hosted', paused: false, hold: null, replacesTurnId: null, replacedBy: null, nativeSurfaces: { 'learner.translation': ['learner_translation'], 'reply.translation': ['reply_translation'], audio: ['audio'] }, speech: { sourceMessageId: 'reply', id: 'speech-1', state: 'succeeded' } } as TurnView



describe('stepProducts', () => {
  it('finds the message fields a step fills through the turn surfaces, and the reply text for the text result', () => {
    const view = { results: [{ port: 'learner_translation', value: { kind: 'wired', producer: { node: 'translate' } } }, { port: 'text', value: { kind: 'wired', producer: { node: 'reply' } } }, { port: 'audio', value: { kind: 'wired', producer: { node: 'speech' } } }] }
    const surfaces = { ...turn, nativeSurfaces: { 'learner.translation': ['learner_translation'], text: ['text'], audio: ['audio'] } }
    const messages = [message({ translation: 'hello', translationState: 'succeeded' }), message({ id: 'reply', sequence: 2, role: 'assistant', text: 'hola de nuevo' })]
    expect(stepProducts(view, surfaces, messages, 'translate')).toEqual([{ result: 'learner_translation', surface: 'learner.translation', role: 'user', field: 'translation', value: 'hello' }])
    expect(stepProducts(view, surfaces, messages, 'reply')).toEqual([{ result: 'text', surface: 'text', role: 'assistant', field: 'text', value: 'hola de nuevo' }])
    expect(stepProducts(view, surfaces, messages, 'speech').map(product => product.field)).toEqual(['speech'])
    expect(stepProducts(view, surfaces, messages, 'other')).toEqual([])
  })
})
