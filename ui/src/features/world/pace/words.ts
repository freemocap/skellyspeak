import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { messageKey } from '../../../domain/localization'
import { DIFFICULTY_LEVELS } from '../../../generated/contracts'

export interface StepWords { name: string; about: string }

/** The single 5-step difficulty ladder for village talks. */
export const LEVEL_WORDS: readonly StepWords[] = [
  { name: difficultyLabel(DIFFICULTY_LEVELS[0]), about: messageKey('One short line, the most common words') },
  { name: difficultyLabel(DIFFICULTY_LEVELS[1]), about: messageKey('Short sentences, everyday words') },
  { name: difficultyLabel(DIFFICULTY_LEVELS[2]), about: messageKey('Everyday talk with a detail or a reason') },
  { name: difficultyLabel(DIFFICULTY_LEVELS[3]), about: messageKey('Normal talk with humor and opinions') },
  { name: difficultyLabel(DIFFICULTY_LEVELS[4]), about: messageKey('How neighbors talk, with sayings and hints') },
]
