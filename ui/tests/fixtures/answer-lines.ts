import type { LinePiece, LinesToBuild, LinesToPick } from '../../src/generated/contracts'

/** Lines to answer an offer of something to drink, for tests and previews. The model that plays the partners
 * wrote them; see docs/notes/town-game-transition/answering-without-a-microphone. */
type Said = readonly [text: string, meaning: string, romanized?: string]
const piece = ([text, meaning, romanized = null]: Said | readonly [string, string, string | null], others: readonly Said[] = [], glued = false): LinePiece =>
  ({ text, meaning, romanized, glued, others: others.map(([text, meaning, romanized]) => ({ text, meaning, romanized: romanized ?? null })) })
const pick = (fits: readonly Said[], misses: readonly (readonly [Said, string])[]): LinesToPick => {
  const line = ([text, meaning, romanized]: Said, instead: string | null) => ({ text, meaning, romanized: romanized ?? null, answers: instead === null, instead })
  const [first, second] = fits, [third, fourth] = misses
  return { lines: [line(third[0], third[1]), line(first, null), line(fourth[0], fourth[1]), line(second, null)] }
}

export const ANSWER_LINES: Record<string, { pick: LinesToPick; build: LinesToBuild }> = {
  spanish: {
    pick: pick([['Un café americano, por favor.', 'A coffee, please.'], ['Prefiero un chocolate bien caliente.', 'I’d rather have a really hot chocolate.']],
      [[['Es café de aquí, local.', 'It is coffee from around here.'], 'Where does the coffee come from?'], [['El café cierra a las ocho.', 'The café closes at eight.'], 'When does the café close?']]),
    build: { spaced: true, lines: [
      { text: 'Quiero un chocolate caliente, por favor.', meaning: 'I want a hot chocolate, please.', romanized: null, pieces: [
        piece(['quiero', 'I want'], [['quiere', 'he or she wants'], ['quieren', 'they want']]), piece(['un', 'a'], [['una', 'a (feminine)']]), piece(['chocolate', 'chocolate']), piece(['caliente', 'hot']), piece(['por favor', 'please'])] },
      { text: 'Me gustaría un café negro.', meaning: 'I would like a black coffee.', romanized: null, pieces: [
        piece(['me gustaría', 'I would like'], [['te gustaría', 'you would like'], ['le gustaría', 'he or she would like']]), piece(['un', 'a'], [['una', 'a (feminine)']]), piece(['café', 'coffee']), piece(['negro', 'black'], [['negra', 'black (feminine)']])] },
    ] },
  },
  arabic: {
    pick: pick([['بدي فنجان قهوة سادة لو سمحت.', 'I want a cup of plain coffee, please.', 'biddī finjān qahwah sādah law samaḥt'], ['ممكن كاسة شاي مع نعنع؟', 'Could I have a glass of tea with mint?', 'mumkin kāsat shāy ma‘ na‘na‘']],
      [[['القهوة هون كتير طيبة.', 'The coffee here is very good.', 'al-qahwah hōn ktīr ṭayyibah'], 'How is the coffee here?'], [['المحل بيفتح من الساعة تمانية الصبح.', 'The place opens at eight in the morning.', 'al-maḥall byiftaḥ min al-sā‘ah tamānyah al-ṣubḥ'], 'When does it open?']]),
    build: { spaced: true, lines: [
      { text: 'بدي فنجان قهوة سادة.', meaning: 'I want a cup of plain coffee.', romanized: 'biddī finjān qahwah sādah', pieces: [
        piece(['بدي', 'I want', 'biddī'], [['بدك', 'you want', 'biddak'], ['بده', 'he wants', 'biddo']]), piece(['فنجان', 'a cup', 'finjān']), piece(['قهوة', 'coffee', 'qahwah']), piece(['سادة', 'plain', 'sādah'])] },
      { text: 'ممكن كاسة شاي أخضر؟', meaning: 'Could I have a glass of green tea?', romanized: 'mumkin kāsat shāy akhḍar', pieces: [
        piece(['ممكن', 'could I have', 'mumkin']), piece(['كاسة', 'a glass', 'kāsat']), piece(['شاي', 'tea', 'shāy']), piece(['أخضر', 'green', 'akhḍar'], [['خضرا', 'green (feminine)', 'khaḍra']])] },
    ] },
  },
  mandarin: {
    pick: pick([['给我来杯热咖啡。', 'A cup of hot coffee for me.', 'gěi wǒ lái bēi rè kāfēi'], ['我要一杯热巧克力。', 'I want a cup of hot chocolate.', 'wǒ yào yì bēi rè qiǎokèlì']],
      [[['我在这里等朋友。', 'I’m waiting for a friend here.', 'wǒ zài zhèlǐ děng péngyou'], 'What are you doing here?'], [['这里的咖啡很好喝。', 'The coffee here is good.', 'zhèlǐ de kāfēi hěn hǎohē'], 'How is the coffee here?']]),
    build: { spaced: false, lines: [
      { text: '我要一杯热咖啡。', meaning: 'I want a cup of hot coffee.', romanized: 'wǒ yào yì bēi rè kāfēi', pieces: [
        piece(['我', 'I', 'wǒ'], [], true), piece(['要', 'want', 'yào'], [], true), piece(['一', 'one', 'yì'], [], true), piece(['杯', 'cup of', 'bēi'], [['个', 'counts things and people', 'gè'], ['本', 'counts books', 'běn']], true), piece(['热', 'hot', 'rè'], [], true), piece(['咖啡', 'coffee', 'kāfēi'])] },
      { text: '请给我热茶。', meaning: 'Hot tea for me, please.', romanized: 'qǐng gěi wǒ rè chá', pieces: [
        piece(['请', 'please', 'qǐng'], [], true), piece(['给', 'give', 'gěi'], [], true), piece(['我', 'I', 'wǒ'], [], true), piece(['热', 'hot', 'rè'], [], true), piece(['茶', 'tea', 'chá'])] },
    ] },
  },
}
