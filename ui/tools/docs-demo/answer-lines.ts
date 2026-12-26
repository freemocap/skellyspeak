import type { AnswerLinesView } from '../../src/domain/conversation/answer-lines'
import { wordsToBuild } from '../../tests/fixtures/words-to-build'

const line = ([text, meaning]: readonly [text: string, meaning: string], instead: string | null) => ({ text, meaning, romanized: null, answers: instead === null, instead })

/** Fixed lines and words that answer the sample partner, who asks what you did at the weekend. In the app an AI writes them. */
export const EXAMPLE_LINES: AnswerLinesView = {
  picked: { state: 'succeeded', error: null, lines: { lines: [
    line(['El mercado abre a las ocho.', 'The market opens at eight.'], 'When does the market open?'),
    line(['Fui al mercado con mi hermana.', 'I went to the market with my sister.'], null),
    line(['Este fin de semana voy a descansar.', 'This weekend I’m going to rest.'], 'What are you going to do this weekend?'),
    line(['Salí de compras el sábado.', 'I went shopping on Saturday.'], null),
  ] } },
  built: { state: 'succeeded', error: null, forms: { state: 'succeeded', error: null }, lines: wordsToBuild({
    marks: ['….', '¿…?', ','],
    ideas: ['Ayer fui al mercado. | Yesterday I went to the market.', 'Salí con mi familia. | I went out with my family.', 'No hice nada. | I did nothing.', 'Vi a un amigo. | I saw a friend.'],
    doing: [
      'ir | to go > voy | I go · vas | you go · va | he, she goes · vamos | we go · van | they go · ir | to go < fui | I went · fuiste | you went · fue | he, she went · fuimos | we went · fueron | they went >> iré | I will go · irás | you will go · irá | he, she will go · iremos | we will go · irán | they will go',
      'salir | to go out > salgo | I go out · sales | you go out · sale | he, she goes out · salimos | we go out · salen | they go out · salir | to go out < salí | I went out · saliste | you went out · salió | he, she went out · salimos | we went out · salieron | they went out >> saldré | I will go out · saldrás | you will go out · saldrá | he, she will go out · saldremos | we will go out · saldrán | they will go out',
      'hacer | to do > hago | I do · haces | you do · hace | he, she does · hacemos | we do · hacen | they do · hacer | to do < hice | I did · hiciste | you did · hizo | he, she did · hicimos | we did · hicieron | they did >> haré | I will do · harás | you will do · hará | he, she will do · haremos | we will do · harán | they will do',
      'ver | to see > veo | I see · ves | you see · ve | he, she sees · vemos | we see · ven | they see · ver | to see < vi | I saw · viste | you saw · vio | he, she saw · vimos | we saw · vieron | they saw >> veré | I will see · verás | you will see · verá | he, she will see · veremos | we will see · verán | they will see',
    ],
    thing: ['mercado | market > mercado | market · mercados | markets', 'familia | family > familia | family · familias | families', 'amigo | friend > amigo | friend (a man) · amiga | friend (a woman) · amigos | friends · amigas | friends (women)', 'libro | book > libro | book · libros | books', 'casa | house > casa | house · casas | houses'],
    quality: ['ayer | yesterday', 'mucho | a lot', 'nada | nothing', 'también | also'],
    small: ['al | to the', 'a | to', 'con | with > con | with · conmigo | with me · contigo | with you', 'mi | my > mi | my (one) · mis | my (several)', 'un | a > un | a (el) · una | a (la) · unos | some (el) · unas | some (la)', 'no | not', 'y | and'],
    phrase: ['sí | yes', 'no | no', 'gracias | thank you'],
  }) },
}
