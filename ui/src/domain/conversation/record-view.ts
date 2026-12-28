import type { ChatMessage,TurnView } from '../../generated/contracts';

/// The conversation's record, exploded: every message as the chat keeps it, and
/// beside it every field the app has filled on that message, named exactly as
/// the data model names it. Fields that a graph run filled carry the graph
/// result names the turn's surfaces map them to, so the record can point back
/// at the machinery.


/// The turn surface each message field is filled from, by the role of the
/// message that owns the field. Surfaces are the keys of `TurnView.nativeSurfaces`.
const SURFACE_OF_FIELD: Record<string, { user?: string; assistant?: string }> = {
  translation: { user: 'learner.translation', assistant: 'reply.translation' },
  wordGloss: { user: 'learner.gloss', assistant: 'reply.gloss' },
  feedback: { user: 'coach_feedback' },
  assessmentState: { user: 'skill_assessment' },
  coachDecision: { user: 'attribution' },
  replyBrief: { assistant: 'reply_brief' },
  replyExplanations: { assistant: 'reply_explanations' },
  replyAssistance: { assistant: 'reply_assistance' },
}






/// The turn's speech request belongs to the message it reads aloud.
const SPEECH_SURFACE = 'audio'



/// What a run step made, as the conversation shows it: the message field a
/// graph result of the step fills, with the field's value. The text result is
/// the partner's message itself; the audio result is the turn's speech request.
export interface StepProduct {
  result: string
  surface: string
  /// Whose message carries the field, and which field.
  role: string
  field: string
  value: unknown
}

const TEXT_SURFACE = 'text'

export function stepProducts(view: { results: Array<{ port: string; value: { kind: string; producer?: { node: string } } }> }, turn: TurnView, messages: ChatMessage[], node: string): StepProduct[] {
  const produced = new Set(view.results.filter(result => result.value.kind === 'wired' && result.value.producer!.node === node).map(result => result.port))
  if (!produced.size || !turn.nativeSurfaces) return []
  const products: StepProduct[] = []
  for (const [surface, results] of Object.entries(turn.nativeSurfaces)) {
    for (const result of results) {
      if (!produced.has(result)) continue
      if (surface === TEXT_SURFACE) {
        const reply = messages.find(message => message.turnId === turn.id && message.role === 'assistant')
        if (reply) products.push({ result, surface, role: reply.role, field: 'text', value: reply.text })
        continue
      }
      if (surface === SPEECH_SURFACE) {
        if (turn.speech) products.push({ result, surface, role: 'assistant', field: 'speech', value: turn.speech })
        continue
      }
      for (const [field, roles] of Object.entries(SURFACE_OF_FIELD)) {
        for (const [role, owned] of Object.entries(roles)) {
          if (owned !== surface) continue
          const message = messages.find(candidate => candidate.turnId === turn.id && candidate.role === role)
          const value = message ? (message as unknown as Record<string, unknown>)[field] : undefined
          if (value !== undefined && value !== null) products.push({ result, surface, role, field, value })
        }
      }
    }
  }
  return products
}
