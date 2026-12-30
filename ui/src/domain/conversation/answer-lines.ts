import type { ChatMessage, LineToPick, LinesToPick, WordsToBuild } from '../../generated/contracts'

/** Lines for answering a message, and how far the writing of them has got. */
export interface LinesLane<T> { lines: T | null; state: string | null; error: string | null }
/** Words to build with, and how far their forms have got, which come after them. */
export interface WordsLane extends LinesLane<WordsToBuild> { forms: { state: string | null; error: string | null } }
export interface AnswerLinesView { picked: LinesLane<LinesToPick>; built: WordsLane }

export function answerLines(message: ChatMessage): AnswerLinesView {
  return {
    picked: { lines: message.linesToPick ?? null, state: message.linesToPickState ?? null, error: message.linesToPickError ?? null },
    built: { lines: message.wordsToBuild ?? null, state: message.wordsToBuildState ?? null, error: message.wordsToBuildError ?? null, forms: { state: message.wordFormsState ?? null, error: message.wordFormsError ?? null } },
  }
}

/** The lines to pick from that answer what was said, without those that answer something else. */
export const answersIn = (lines: AnswerLinesView | undefined): readonly LineToPick[] => lines?.picked.lines?.lines.filter(({ answers }) => answers) ?? []
