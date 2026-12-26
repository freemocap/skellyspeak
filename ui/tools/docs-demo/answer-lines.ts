import type { AnswerLinesView } from '../../src/domain/conversation/answer-lines'
import type { LinePiece, WordForm } from '../../src/generated/contracts'

type Word = readonly [text: string, meaning: string]
const form = ([text, meaning]: Word): WordForm => ({ text, meaning, romanized: null })
const piece = (word: Word, ...others: readonly Word[]): LinePiece => ({ ...form(word), glued: false, others: others.map(form) })
const line = ([text, meaning]: Word, instead: string | null) => ({ text, meaning, romanized: null, answers: instead === null, instead })

/** Fixed lines that answer the sample partner, who asks what you did at the weekend. In the app an AI writes them. */
export const EXAMPLE_LINES: AnswerLinesView = {
  picked: { state: 'succeeded', error: null, lines: { lines: [
    line(['El mercado abre a las ocho.', 'The market opens at eight.'], 'When does the market open?'),
    line(['Fui al mercado con mi hermana.', 'I went to the market with my sister.'], null),
    line(['Este fin de semana voy a descansar.', 'This weekend I’m going to rest.'], 'What are you going to do this weekend?'),
    line(['Salí de compras el sábado.', 'I went shopping on Saturday.'], null),
  ] } },
  built: { state: 'succeeded', error: null, lines: { spaced: true, lines: [
    { text: 'Ayer fui al mercado.', meaning: 'Yesterday I went to the market.', romanized: null, pieces: [
      piece(['ayer', 'yesterday']), piece(['fui', 'I went'], ['voy', 'I go'], ['fue', 'he or she went']), piece(['al', 'to the']), piece(['mercado', 'market'])] },
    { text: 'Salí de compras con mi familia.', meaning: 'I went shopping with my family.', romanized: null, pieces: [
      piece(['salí', 'I went out'], ['salgo', 'I go out'], ['salió', 'he or she went out']), piece(['de compras', 'shopping']), piece(['con', 'with']), piece(['mi', 'my'], ['mis', 'my (several)']), piece(['familia', 'family'])] },
  ] } },
}
