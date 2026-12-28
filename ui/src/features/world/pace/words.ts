import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { messageKey } from '../../../domain/localization'
import { DIFFICULTY_LEVELS, type PacingSide } from '../../../generated/contracts'

/** What the two sides of a talk are called, and every step of them. */
export const SIDES: readonly PacingSide[] = ['understanding', 'speaking']
export const TITLES: Record<PacingSide, string> = { understanding: messageKey('Comprehension'), speaking: messageKey('Speaking') }

export interface StepWords { name: string; about: string }
export const STEP_WORDS: Record<PacingSide, readonly StepWords[]> = {
  understanding: [
    { name: difficultyLabel(DIFFICULTY_LEVELS[0]), about: messageKey('One short line, the most common words') },
    { name: difficultyLabel(DIFFICULTY_LEVELS[1]), about: messageKey('Short sentences, everyday words') },
    { name: difficultyLabel(DIFFICULTY_LEVELS[2]), about: messageKey('Everyday talk with a detail or a reason') },
    { name: difficultyLabel(DIFFICULTY_LEVELS[3]), about: messageKey('Normal talk with humor and opinions') },
    { name: difficultyLabel(DIFFICULTY_LEVELS[4]), about: messageKey('How neighbors talk, with sayings and hints') },
  ],
  speaking: [
    { name: messageKey('A word'), about: messageKey('Yes, no, or one of two things') },
    { name: messageKey('A sentence'), about: messageKey('What, who, where, how') },
    { name: messageKey('A reason'), about: messageKey('Why, or how you know') },
  ],
}
