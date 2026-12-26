import type { ChatMessage, LinesToBuild, LinesToPick } from '../../generated/contracts'

/** Lines for answering a message, and how far the writing of them has got. */
export interface LinesLane<T> { lines: T | null; state: string | null; error: string | null }
export interface AnswerLinesView { picked: LinesLane<LinesToPick>; built: LinesLane<LinesToBuild> }

export function answerLines(message: ChatMessage): AnswerLinesView {
  return {
    picked: { lines: message.linesToPick ?? null, state: message.linesToPickState ?? null, error: message.linesToPickError ?? null },
    built: { lines: message.linesToBuild ?? null, state: message.linesToBuildState ?? null, error: message.linesToBuildError ?? null },
  }
}
