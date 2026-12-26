// One visit to the café in three languages. The lines to pick and to build were written by the model that plays the
// villagers, from the two instructions in ../what-the-ai-wrote.md, and gone over by hand. No speaker has read them.
import type { PersonLook, RegionLook } from '../../../../../ui/src/generated/contracts'

export type Facts = Record<string, string>
export interface Fit { text: string; meaning: string; sets: Facts }
export interface Miss { text: string; meaning: string; instead: string }
/** One word of a line, and other forms of it that would be wrong there. */
export interface Piece { text: string; meaning: string; others?: readonly (readonly [string, string])[] }
export interface Built { text: string; meaning: string; pieces: readonly Piece[]; sets: Facts }
export interface Beat {
  /** Which of their lines it is, once it is known what came before. */
  says: (facts: Facts) => string
  fits: readonly [Fit, Fit]
  misses: readonly [Miss, Miss]
  built: readonly [Built, Built]
  /** The sketch asks no AI. It reads a line by these words, the first that is found. */
  words: readonly (readonly [Facts, readonly string[]])[]
}
export interface Talk {
  id: string; label: string; tag: string; dir: 'ltr' | 'rtl'; spaced: boolean
  who: string; look: PersonLook; region: RegionLook; seed: string
  lines: Record<string, readonly [string, string]>
  puzzled: readonly [string, string]
  beats: readonly Beat[]
}

const says = {
  order: () => 'order',
  how: ({ drink }: Facts) => `how_${drink}`,
  eat: ({ how }: Facts) => `eat_${how}`,
  taste: ({ food }: Facts) => `taste_${food}`,
  back: ({ taste }: Facts) => `back_${taste}`,
}
const coffee = { drink: 'coffee' }, tea = { drink: 'tea' }, chocolate = { drink: 'chocolate' }
const milk = { how: 'milk' }, sugar = { how: 'sugar' }, plain = { how: 'plain' }
const bread = { food: 'bread' }, ice = { food: 'ice' }, nothing = { food: 'nothing' }
const good = { taste: 'good' }, bad = { taste: 'bad' }, yes = { back: 'yes' }, no = { back: 'no' }

const person = (look: Partial<PersonLook>): PersonLook => ({ skin: 'tan', hair: 'black', cut: 'curly', headwear: 'none', top: 'white', bottom: 'charcoal', skirt: false, apron: 'teak', beard: false, glasses: false, ...look })

const spanish: Talk = {
  id: 'spanish', label: 'Español', tag: 'es-MX', dir: 'ltr', spaced: true, who: 'Diego', look: person({}), seed: 'oaxaca-valley',
  region: { grass: 'dry', paving: 'cobble', stone: 'limestone', cliff: 'limestone', wall: 'stucco', paints: ['ochre', 'rose', 'mint', 'cobalt'], roof: 'flat', roof_paint: 'clay', frame: 'wood', accents: ['teal', 'red', 'gold'], arched: true, chimneys: false, trees: ['olive', 'oak', 'cactus'], shrubs: ['agave', 'bush'], lamp: 'iron', landmark: 'none', snowy_winter: false },
  puzzled: ['¿Mande? No entendí.', 'Pardon? I didn’t understand.'],
  lines: {
    order: ['Buenos días. Bienvenido al café. ¿Qué te gustaría tomar: café, té o chocolate?', 'Good morning. Welcome to the café. What would you like: coffee, tea or chocolate?'],
    how_coffee: ['Aquí tienes tu café. Son cuatro monedas, gracias. ¿Lo quieres con leche o con azúcar?', 'Here is your coffee. That’s four coins, thank you. Do you want it with milk or with sugar?'],
    how_tea: ['Aquí tienes tu té. Son tres monedas, gracias. ¿Lo quieres con leche o con azúcar?', 'Here is your tea. That’s three coins, thank you. Do you want it with milk or with sugar?'],
    how_chocolate: ['Aquí tienes tu chocolate. Son cinco monedas, gracias. ¿Lo quieres con leche o con azúcar?', 'Here is your chocolate. That’s five coins, thank you. Do you want it with milk or with sugar?'],
    eat_milk: ['Con leche, muy bien. ¿Quieres algo de comer? Hay pan dulce y helado.', 'With milk, very good. Do you want something to eat? There is sweet bread and ice cream.'],
    eat_sugar: ['Con azúcar, muy bien. ¿Quieres algo de comer? Hay pan dulce y helado.', 'With sugar, very good. Do you want something to eat? There is sweet bread and ice cream.'],
    eat_plain: ['Así nada más, muy bien. ¿Quieres algo de comer? Hay pan dulce y helado.', 'Just like that, very good. Do you want something to eat? There is sweet bread and ice cream.'],
    taste_bread: ['Aquí está el pan, recién hecho. ¿Y qué tal sabe lo que tomas?', 'Here is the bread, freshly made. And how is your drink?'],
    taste_ice: ['Aquí está el helado. ¿Y qué tal sabe lo que tomas?', 'Here is the ice cream. And how is your drink?'],
    taste_nothing: ['Está bien, solo para tomar. ¿Y qué tal sabe?', 'All right, only a drink. And how is it?'],
    back_good: ['¡Qué bueno! Eres mi primer cliente desde las espinas. ¿Vas a regresar mañana?', 'How nice! You are my first customer since the thorns. Are you coming back tomorrow?'],
    back_bad: ['Mañana lo hago mejor. Eres mi primer cliente desde las espinas. ¿Vas a regresar mañana?', 'Tomorrow I’ll make it better. You are my first customer since the thorns. Are you coming back tomorrow?'],
    bye_yes: ['¡Qué gusto! Te espero mañana. Que te vaya bien.', 'What a pleasure! I’ll be waiting for you tomorrow. Take care.'],
    bye_no: ['Cuando quieras. Aquí siempre hay un lugar para ti. Que te vaya bien.', 'Whenever you like. There is always a place for you here. Take care.'],
  },
  beats: [
    { says: says.order,
      fits: [{ text: 'Un café americano, por favor.', meaning: 'A coffee, please.', sets: coffee }, { text: 'Prefiero un chocolate bien caliente.', meaning: 'I’d rather have a really hot chocolate.', sets: chocolate }],
      misses: [{ text: 'Es café de aquí, local.', meaning: 'It is coffee from around here.', instead: 'Where does the coffee come from?' }, { text: 'El café cierra a las ocho.', meaning: 'The café closes at eight.', instead: 'When does the café close?' }],
      built: [
        { sets: chocolate, text: 'Quiero un chocolate caliente, por favor.', meaning: 'I want a hot chocolate, please.', pieces: [{ text: 'quiero', meaning: 'I want', others: [['quiere', 'he or she wants'], ['quieren', 'they want']] }, { text: 'un', meaning: 'a', others: [['una', 'a (feminine)']] }, { text: 'chocolate', meaning: 'chocolate' }, { text: 'caliente', meaning: 'hot' }, { text: 'por favor', meaning: 'please' }] },
        { sets: coffee, text: 'Me gustaría un café negro.', meaning: 'I would like a black coffee.', pieces: [{ text: 'me gustaría', meaning: 'I would like', others: [['te gustaría', 'you would like'], ['le gustaría', 'he or she would like']] }, { text: 'un', meaning: 'a', others: [['una', 'a (feminine)']] }, { text: 'café', meaning: 'coffee' }, { text: 'negro', meaning: 'black', others: [['negra', 'black (feminine)']] }] },
      ],
      words: [[coffee, ['cafe', 'americano']], [chocolate, ['chocolate']], [tea, ['te']]] },
    { says: says.how,
      fits: [{ text: 'Solo con un poco de leche.', meaning: 'Just with a little milk.', sets: milk }, { text: 'Con mucha azúcar, por favor.', meaning: 'With a lot of sugar, please.', sets: sugar }],
      misses: [{ text: 'Son monedas de otro país.', meaning: 'They are coins from another country.', instead: 'What kind of coins are those?' }, { text: 'También tenemos leche de coco.', meaning: 'We have coconut milk as well.', instead: 'What else do you have?' }],
      built: [
        { sets: milk, text: 'Lo quiero con mucha leche.', meaning: 'I want it with a lot of milk.', pieces: [{ text: 'lo', meaning: 'it', others: [['la', 'it (feminine)']] }, { text: 'quiero', meaning: 'I want', others: [['quiere', 'he or she wants'], ['queremos', 'we want']] }, { text: 'con', meaning: 'with' }, { text: 'mucha', meaning: 'a lot of (feminine)', others: [['mucho', 'a lot of (masculine)']] }, { text: 'leche', meaning: 'milk' }] },
        { sets: sugar, text: 'Solo con un poco de azúcar.', meaning: 'Just with a little sugar.', pieces: [{ text: 'solo', meaning: 'only' }, { text: 'con', meaning: 'with' }, { text: 'un poco de', meaning: 'a little' }, { text: 'azúcar', meaning: 'sugar' }] },
      ],
      words: [[plain, ['sin', 'nada']], [milk, ['leche']], [sugar, ['azucar']], [plain, ['no', 'asi', 'negro']]] },
    { says: says.eat,
      fits: [{ text: 'Dame una pieza de pan.', meaning: 'Give me a piece of sweet bread.', sets: bread }, { text: 'No, así está bien, gracias.', meaning: 'No, it’s fine like this, thanks.', sets: nothing }],
      misses: [{ text: 'Me gusta el café caliente.', meaning: 'I like my coffee hot.', instead: 'How do you like your coffee?' }, { text: 'El helado se hace con leche.', meaning: 'Ice cream is made with milk.', instead: 'What is ice cream made of?' }],
      built: [
        { sets: bread, text: 'Dame un pan dulce, por favor.', meaning: 'Give me a sweet bread, please.', pieces: [{ text: 'dame', meaning: 'give me', others: [['danos', 'give us'], ['dale', 'give him or her']] }, { text: 'un', meaning: 'a', others: [['una', 'a (feminine)']] }, { text: 'pan dulce', meaning: 'sweet bread' }, { text: 'por favor', meaning: 'please' }] },
        { sets: ice, text: 'Prefiero el helado de vainilla.', meaning: 'I’d rather have the vanilla ice cream.', pieces: [{ text: 'prefiero', meaning: 'I prefer', others: [['prefieres', 'you prefer'], ['prefiere', 'he or she prefers']] }, { text: 'el', meaning: 'the', others: [['la', 'the (feminine)']] }, { text: 'helado', meaning: 'ice cream' }, { text: 'de vainilla', meaning: 'vanilla' }] },
      ],
      words: [[bread, ['pan']], [ice, ['helado', 'vainilla']], [nothing, ['no', 'nada', 'asi']]] },
    { says: says.taste,
      fits: [{ text: 'Está muy rico, muchas gracias.', meaning: 'It’s really good, thank you very much.', sets: good }, { text: 'Sabe un poco amargo todavía.', meaning: 'It still tastes a bit bitter.', sets: bad }],
      misses: [{ text: 'Tomo café todas las mañanas.', meaning: 'I drink coffee every morning.', instead: 'How often do you drink coffee?' }, { text: 'Prefiero el pan con mantequilla.', meaning: 'I prefer bread with butter.', instead: 'How do you like your bread?' }],
      built: [
        { sets: good, text: 'Sabe muy rico, gracias.', meaning: 'It tastes really good, thanks.', pieces: [{ text: 'sabe', meaning: 'it tastes', others: [['sabes', 'you know'], ['saben', 'they taste']] }, { text: 'muy', meaning: 'very' }, { text: 'rico', meaning: 'good, tasty', others: [['rica', 'tasty (feminine)']] }, { text: 'gracias', meaning: 'thanks' }] },
        { sets: bad, text: 'Está un poco caliente todavía.', meaning: 'It is still a little hot.', pieces: [{ text: 'está', meaning: 'it is', others: [['estás', 'you are'], ['están', 'they are']] }, { text: 'un poco', meaning: 'a little' }, { text: 'caliente', meaning: 'hot' }, { text: 'todavía', meaning: 'still' }] },
      ],
      words: [[bad, ['amargo', 'caliente', 'fuerte', 'frio', 'mal', 'malo', 'feo']], [good, ['rico', 'bueno', 'buenisimo', 'bien', 'gusta', 'delicioso', 'excelente']]] },
    { says: says.back,
      fits: [{ text: 'Seguro, vendré por un café.', meaning: 'Sure, I’ll come for a coffee.', sets: yes }, { text: 'Tal vez el próximo lunes.', meaning: 'Maybe next Monday.', sets: no }],
      misses: [{ text: 'Tuve muchos clientes ayer también.', meaning: 'I had a lot of customers yesterday as well.', instead: 'How did it go yesterday?' }, { text: 'Las espinas son muy peligrosas.', meaning: 'The thorns are very dangerous.', instead: 'What are the thorns like?' }],
      built: [
        { sets: yes, text: 'Sí, vendré por un pan.', meaning: 'Yes, I’ll come for some bread.', pieces: [{ text: 'sí', meaning: 'yes' }, { text: 'vendré', meaning: 'I will come', others: [['vendrás', 'you will come'], ['vendrá', 'he or she will come']] }, { text: 'por', meaning: 'for' }, { text: 'un pan', meaning: 'a bread' }] },
        { sets: no, text: 'No sé, tal vez otro día.', meaning: 'I don’t know, maybe another day.', pieces: [{ text: 'no sé', meaning: 'I don’t know', others: [['no sabes', 'you don’t know']] }, { text: 'tal vez', meaning: 'maybe' }, { text: 'otro', meaning: 'another', others: [['otra', 'another (feminine)']] }, { text: 'día', meaning: 'day' }] },
      ],
      words: [[no, ['no', 'tal vez', 'quiza', 'quizas', 'otro', 'lunes']], [yes, ['si', 'claro', 'seguro', 'manana', 'vendre', 'regreso', 'vuelvo']]] },
  ],
}

const arabic: Talk = {
  id: 'arabic', label: 'العربية', tag: 'ar-LB', dir: 'rtl', spaced: true, who: 'كريم', look: person({ top: 'cream', bottom: 'teak', apron: 'leaf' }), seed: 'levant-hills',
  region: { grass: 'meadow', paving: 'flagstone', stone: 'limestone', cliff: 'limestone', wall: 'stone', paints: ['limestone', 'cream'], roof: 'gable', roof_paint: 'clay', frame: 'teak', accents: ['teal', 'red'], arched: true, chimneys: false, trees: ['olive', 'cypress', 'pine'], shrubs: ['bush'], lamp: 'iron', landmark: 'none', snowy_winter: false },
  puzzled: ['نعم؟ ما فهمت عليك.', 'Pardon? I didn’t understand you.'],
  lines: {
    order: ['يسعد صباحك، أهلاً وسهلاً فيك. شو حابب تشرب؟ قهوة، شاي ولا كاكاو؟', 'Good morning, welcome. What would you like to drink: coffee, tea or cocoa?'],
    how_coffee: ['تفضل، هي قهوتك. الحساب أربعة. بدك إياها مع حليب ولا مع سكر؟', 'Here is your coffee. That’s four. Do you want it with milk or with sugar?'],
    how_tea: ['تفضل، هاد الشاي. الحساب تلاتة. بدك إياه مع حليب ولا مع سكر؟', 'Here is the tea. That’s three. Do you want it with milk or with sugar?'],
    how_chocolate: ['تفضل، هاد الكاكاو. الحساب خمسة. بدك إياه مع حليب ولا مع سكر؟', 'Here is the cocoa. That’s five. Do you want it with milk or with sugar?'],
    eat_milk: ['مع حليب، تمام. حابب تاكل شي؟ في خبز حلو وبوظة.', 'With milk, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    eat_sugar: ['مع سكر، تمام. حابب تاكل شي؟ في خبز حلو وبوظة.', 'With sugar, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    eat_plain: ['سادة، تمام. حابب تاكل شي؟ في خبز حلو وبوظة.', 'Plain, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    taste_bread: ['تفضل الخبز، هلق طلع من الفرن. وكيف الطعمة؟ عجبتك؟', 'Here is the bread, just out of the oven. And how is the taste? Do you like it?'],
    taste_ice: ['تفضل البوظة. وكيف الطعمة؟ عجبتك؟', 'Here is the ice cream. And how is the taste? Do you like it?'],
    taste_nothing: ['ماشي، بس هيك. وكيف الطعمة؟ عجبتك؟', 'All right, just that. And how is the taste? Do you like it?'],
    back_good: ['يا سلام! إنت أول زبون عندي من وقت ما طلع الشوك. رح ترجع بكرة؟', 'Wonderful! You are my first customer since the thorns came. Are you coming back tomorrow?'],
    back_bad: ['بكرة رح تكون أحسن إن شاء الله. إنت أول زبون عندي من وقت ما طلع الشوك. رح ترجع بكرة؟', 'It will be better tomorrow, God willing. You are my first customer since the thorns came. Are you coming back tomorrow?'],
    bye_yes: ['أهلاً وسهلاً! رح أستناك بكرة. دير بالك على حالك.', 'You’re welcome! I’ll wait for you tomorrow. Take care of yourself.'],
    bye_no: ['على راحتك، بأي وقت المحل محلك. دير بالك على حالك.', 'As you like, the place is yours at any time. Take care of yourself.'],
  },
  beats: [
    { says: says.order,
      fits: [{ text: 'بدي فنجان قهوة سادة لو سمحت.', meaning: 'I want a cup of plain coffee, please.', sets: coffee }, { text: 'ممكن كاسة شاي مع نعنع؟', meaning: 'Could I have a glass of tea with mint?', sets: tea }],
      misses: [{ text: 'القهوة هون كتير طيبة.', meaning: 'The coffee here is very good.', instead: 'How is the coffee here?' }, { text: 'المحل بيفتح من الساعة تمانية الصبح.', meaning: 'The place opens at eight in the morning.', instead: 'When does it open?' }],
      built: [
        { sets: coffee, text: 'بدي فنجان قهوة سادة.', meaning: 'I want a cup of plain coffee.', pieces: [{ text: 'بدي', meaning: 'I want', others: [['بدك', 'you want'], ['بده', 'he wants']] }, { text: 'فنجان', meaning: 'a cup' }, { text: 'قهوة', meaning: 'coffee' }, { text: 'سادة', meaning: 'plain' }] },
        { sets: tea, text: 'ممكن كاسة شاي أخضر؟', meaning: 'Could I have a glass of green tea?', pieces: [{ text: 'ممكن', meaning: 'could I have' }, { text: 'كاسة', meaning: 'a glass' }, { text: 'شاي', meaning: 'tea' }, { text: 'أخضر', meaning: 'green', others: [['خضرا', 'green (feminine)']] }] },
      ],
      words: [[coffee, ['قهوة', 'قهوه', 'ahwe', 'ahwa', 'qahwa', 'qahwe']], [tea, ['شاي', 'shay', 'chai']], [chocolate, ['كاكاو', 'شوكول', 'kakaw', 'shokol']]] },
    { says: says.how,
      fits: [{ text: 'مع شوية حليب، لو سمحت.', meaning: 'With a little milk, please.', sets: milk }, { text: 'سادة، بدون سكر.', meaning: 'Plain, without sugar.', sets: plain }],
      misses: [{ text: 'المصاري من بلد تاني.', meaning: 'The money is from another country.', instead: 'What kind of money is that?' }, { text: 'الحليب موجود بالبراد.', meaning: 'The milk is in the fridge.', instead: 'Where is the milk?' }],
      built: [
        { sets: milk, text: 'بس مع شوية حليب.', meaning: 'Just with a little milk.', pieces: [{ text: 'بس', meaning: 'just' }, { text: 'مع', meaning: 'with' }, { text: 'شوية', meaning: 'a little' }, { text: 'حليب', meaning: 'milk' }] },
        { sets: plain, text: 'لا، سادة لو سمحت.', meaning: 'No, plain please.', pieces: [{ text: 'لا', meaning: 'no' }, { text: 'سادة', meaning: 'plain' }, { text: 'لو سمحت', meaning: 'please', others: [['لو سمحتي', 'please (to a woman)'], ['لو سمحتوا', 'please (to several)']] }] },
      ],
      words: [[plain, ['بدون', 'سادة', 'ساده', 'bidun', 'bidoun', 'sada']], [milk, ['حليب', 'halib', 'haleeb']], [sugar, ['سكر', 'sukkar', 'sokkar']], [plain, ['لا', 'la']]] },
    { says: says.eat,
      fits: [{ text: 'بدي قطعة من الخبز الحلو.', meaning: 'I want a piece of the sweet bread.', sets: bread }, { text: 'لا شكراً، هيك كفاية.', meaning: 'No thanks, that’s enough.', sets: nothing }],
      misses: [{ text: 'بحب آكل الخبز مع زيت.', meaning: 'I like to eat bread with oil.', instead: 'How do you like your bread?' }, { text: 'البوظة بتدوب بسرعة.', meaning: 'Ice cream melts quickly.', instead: 'Why eat ice cream so fast?' }],
      built: [
        { sets: bread, text: 'بدي قطعة خبز حلو، لو سمحت.', meaning: 'I want a piece of sweet bread, please.', pieces: [{ text: 'بدي', meaning: 'I want', others: [['بدك', 'you want'], ['بده', 'he wants']] }, { text: 'قطعة', meaning: 'a piece' }, { text: 'خبز', meaning: 'bread' }, { text: 'حلو', meaning: 'sweet', others: [['حلوة', 'sweet (feminine)']] }, { text: 'لو سمحت', meaning: 'please' }] },
        { sets: ice, text: 'ممكن كاسة بوظة صغيرة؟', meaning: 'Could I have a small cup of ice cream?', pieces: [{ text: 'ممكن', meaning: 'could I have' }, { text: 'كاسة', meaning: 'a cup' }, { text: 'بوظة', meaning: 'ice cream' }, { text: 'صغيرة', meaning: 'small', others: [['صغير', 'small (masculine)']] }] },
      ],
      words: [[bread, ['خبز', 'khobz', 'khubz']], [ice, ['بوظة', 'بوظه', 'buza', 'bouza']], [nothing, ['لا', 'كفاية', 'بس', 'la']]] },
    { says: says.taste,
      fits: [{ text: 'كتير طيبة، يسلموا إيديك.', meaning: 'Very good, bless your hands.', sets: good }, { text: 'مرّة شوي بالنسبة إلي.', meaning: 'A little bitter for me.', sets: bad }],
      misses: [{ text: 'بشرب قهوة كل يوم الصبح.', meaning: 'I drink coffee every morning.', instead: 'How often do you drink coffee?' }, { text: 'الطاولة هونيك فاضية.', meaning: 'The table over there is free.', instead: 'Which table is free?' }],
      built: [
        { sets: good, text: 'الطعمة كتير طيبة، يسلموا.', meaning: 'It’s very good, thank you.', pieces: [{ text: 'الطعمة', meaning: 'the taste' }, { text: 'كتير', meaning: 'very' }, { text: 'طيبة', meaning: 'good', others: [['طيب', 'good (masculine)'], ['طيبين', 'good (several)']] }, { text: 'يسلموا', meaning: 'thank you' }] },
        { sets: bad, text: 'لسا سخنة شوي.', meaning: 'It is still a little hot.', pieces: [{ text: 'لسا', meaning: 'still' }, { text: 'سخنة', meaning: 'hot', others: [['سخن', 'hot (masculine)']] }, { text: 'شوي', meaning: 'a little' }] },
      ],
      words: [[bad, ['مرة', 'مر ', 'سخن', 'بارد', 'sikhn', 'sokhn']], [good, ['طيب', 'تمام', 'منيح', 'زاكي', 'عجبتني', 'يسلمو', 'tayyib', 'tayyeb', 'tamam', 'mnih']]] },
    { says: says.back,
      fits: [{ text: 'أكيد، رح أجي مع رفقاتي.', meaning: 'Sure, I’ll come with my friends.', sets: yes }, { text: 'والله ما بعرف، يمكن الأسبوع الجاي.', meaning: 'I really don’t know, maybe next week.', sets: no }],
      misses: [{ text: 'بلشت شغل هون من سنتين.', meaning: 'I started working here two years ago.', instead: 'How long have you worked here?' }, { text: 'الشوك كتير بيوجع.', meaning: 'Thorns hurt a lot.', instead: 'What are the thorns like?' }],
      built: [
        { sets: yes, text: 'أكيد، رح أجي مع رفقاتي.', meaning: 'Sure, I’ll come with my friends.', pieces: [{ text: 'أكيد', meaning: 'sure' }, { text: 'رح', meaning: 'going to' }, { text: 'أجي', meaning: 'I come', others: [['تجي', 'you come'], ['يجي', 'he comes']] }, { text: 'مع', meaning: 'with' }, { text: 'رفقاتي', meaning: 'my friends', others: [['رفقاتك', 'your friends']] }] },
        { sets: no, text: 'إن شاء الله، بس بكرة مشغول.', meaning: 'God willing, but I’m busy tomorrow.', pieces: [{ text: 'إن شاء الله', meaning: 'God willing' }, { text: 'بس', meaning: 'but' }, { text: 'بكرة', meaning: 'tomorrow', others: [['مبارح', 'yesterday']] }, { text: 'مشغول', meaning: 'busy', others: [['مشغولة', 'busy (feminine)']] }] },
      ],
      words: [[no, ['ما بعرف', 'يمكن', 'مشغول', 'لا', 'la', 'yimkin']], [yes, ['اكيد', 'ايه', 'اه', 'رح', 'بكرة', 'akid', 'eh', 'bukra']]] },
  ],
}

const mandarin: Talk = {
  id: 'mandarin', label: '中文', tag: 'zh-CN', dir: 'ltr', spaced: false, who: '子轩', look: person({ skin: 'fair', cut: 'short', bottom: 'teak', apron: 'leaf' }), seed: 'sichuan-tea-hills',
  region: { grass: 'lush', paving: 'flagstone', stone: 'stone', cliff: 'stone', wall: 'lattice', paints: ['plaster', 'white'], roof: 'eaves', roof_paint: 'charcoal', frame: 'teak', accents: ['red', 'gold'], arched: false, chimneys: false, trees: ['bamboo', 'bamboo', 'blossom', 'oak'], shrubs: ['bush'], lamp: 'paper', landmark: 'none', snowy_winter: false },
  puzzled: ['啊？我没听懂。', 'Huh? I didn’t get that.'],
  lines: {
    order: ['早啊，快请进。想喝点什么？咖啡、茶，还是热巧克力？', 'Good morning, come in. What would you like to drink: coffee, tea or hot chocolate?'],
    how_coffee: ['给，你的咖啡。四块钱，谢谢。加奶还是加糖？', 'Here, your coffee. Four, thank you. With milk or with sugar?'],
    how_tea: ['给，你的茶。三块钱，谢谢。加奶还是加糖？', 'Here, your tea. Three, thank you. With milk or with sugar?'],
    how_chocolate: ['给，你的热巧克力。五块钱，谢谢。加奶还是加糖？', 'Here, your hot chocolate. Five, thank you. With milk or with sugar?'],
    eat_milk: ['加奶，行。想吃点什么吗？有甜面包，还有冰淇淋。', 'With milk, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    eat_sugar: ['加糖，行。想吃点什么吗？有甜面包，还有冰淇淋。', 'With sugar, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    eat_plain: ['就这么喝，行。想吃点什么吗？有甜面包，还有冰淇淋。', 'Just like that, all right. Would you like something to eat? There is sweet bread and ice cream.'],
    taste_bread: ['面包来了，刚做的。喝着怎么样？味道行吗？', 'Here is the bread, just made. How is your drink? Does it taste all right?'],
    taste_ice: ['冰淇淋来了。喝着怎么样？味道行吗？', 'Here is the ice cream. How is your drink? Does it taste all right?'],
    taste_nothing: ['好，那就光喝。味道怎么样？', 'Fine, only a drink then. How does it taste?'],
    back_good: ['太好了！你是长荆棘以后我这儿的第一个客人。明天还来吗？', 'Great! You are the first guest here since the thorns grew. Are you coming again tomorrow?'],
    back_bad: ['明天我会做得更好。你是长荆棘以后我这儿的第一个客人。明天还来吗？', 'Tomorrow I’ll make it better. You are the first guest here since the thorns grew. Are you coming again tomorrow?'],
    bye_yes: ['太好了！明天我在这儿等你。慢走啊。', 'Great! I’ll wait for you here tomorrow. Take care.'],
    bye_no: ['没关系，想来随时来，这儿总有你的位子。慢走啊。', 'Never mind, come whenever you like, there is always a seat for you. Take care.'],
  },
  beats: [
    { says: says.order,
      fits: [{ text: '给我来杯热咖啡。', meaning: 'A cup of hot coffee for me.', sets: coffee }, { text: '我要一杯热巧克力。', meaning: 'I want a cup of hot chocolate.', sets: chocolate }],
      misses: [{ text: '我在这里等朋友。', meaning: 'I’m waiting for a friend here.', instead: 'What are you doing here?' }, { text: '这里的咖啡很好喝。', meaning: 'The coffee here is good.', instead: 'How is the coffee here?' }],
      built: [
        { sets: coffee, text: '我要一杯热咖啡。', meaning: 'I want a cup of hot coffee.', pieces: [{ text: '我', meaning: 'I' }, { text: '要', meaning: 'want' }, { text: '一', meaning: 'one' }, { text: '杯', meaning: 'cup of', others: [['个', 'counts things and people'], ['本', 'counts books']] }, { text: '热', meaning: 'hot' }, { text: '咖啡', meaning: 'coffee' }] },
        { sets: tea, text: '请给我一壶茶。', meaning: 'Please give me a pot of tea.', pieces: [{ text: '请', meaning: 'please' }, { text: '给我', meaning: 'give me', others: [['给你', 'give you']] }, { text: '一', meaning: 'one' }, { text: '壶', meaning: 'pot of', others: [['只', 'counts animals'], ['本', 'counts books']] }, { text: '茶', meaning: 'tea' }] },
      ],
      words: [[coffee, ['咖啡', 'kafei']], [chocolate, ['巧克力', 'qiaokeli']], [tea, ['茶', 'cha']]] },
    { says: says.how,
      fits: [{ text: '加一点点牛奶。', meaning: 'Add a tiny bit of milk.', sets: milk }, { text: '不用了，谢谢你。', meaning: 'No need, thank you.', sets: plain }],
      misses: [{ text: '我们一共四个人。', meaning: 'There are four of us.', instead: 'How many are you?' }, { text: '牛奶在冰箱里。', meaning: 'The milk is in the fridge.', instead: 'Where is the milk?' }],
      built: [
        { sets: milk, text: '我想加一点奶。', meaning: 'I’d like to add a little milk.', pieces: [{ text: '我', meaning: 'I' }, { text: '想', meaning: 'would like' }, { text: '加', meaning: 'add' }, { text: '一点', meaning: 'a little', others: [['一个', 'one piece']] }, { text: '奶', meaning: 'milk' }] },
        { sets: plain, text: '不用了，谢谢。', meaning: 'No need, thanks.', pieces: [{ text: '不用', meaning: 'no need', others: [['不是', 'is not']] }, { text: '了', meaning: 'any more', others: [['的', '’s, of'], ['吗', 'makes a question']] }, { text: '谢谢', meaning: 'thanks' }] },
      ],
      words: [[plain, ['不用', '不加', '不要', 'buyong', 'bu yong']], [milk, ['奶', 'nai']], [sugar, ['糖', 'tang']]] },
    { says: says.eat,
      fits: [{ text: '来一个甜面包吧。', meaning: 'A sweet bread then.', sets: bread }, { text: '不用了，谢谢。', meaning: 'No need, thanks.', sets: nothing }],
      misses: [{ text: '我喜欢喝热的。', meaning: 'I like to drink it hot.', instead: 'How do you like to drink it?' }, { text: '冰淇淋是草莓味的。', meaning: 'The ice cream is strawberry flavored.', instead: 'What flavor is the ice cream?' }],
      built: [
        { sets: bread, text: '我要一个甜面包。', meaning: 'I want a sweet bread.', pieces: [{ text: '我', meaning: 'I' }, { text: '要', meaning: 'want' }, { text: '一', meaning: 'one' }, { text: '个', meaning: 'counts things', others: [['杯', 'cup of'], ['本', 'counts books']] }, { text: '甜面包', meaning: 'sweet bread' }] },
        { sets: ice, text: '请给我两个冰淇淋。', meaning: 'Please give me two ice creams.', pieces: [{ text: '请', meaning: 'please' }, { text: '给我', meaning: 'give me', others: [['给你', 'give you']] }, { text: '两', meaning: 'two of', others: [['二', 'the number two']] }, { text: '个', meaning: 'counts things', others: [['杯', 'cup of'], ['本', 'counts books']] }, { text: '冰淇淋', meaning: 'ice cream' }] },
      ],
      words: [[nothing, ['不用', '不要', '不吃', 'bu ']], [bread, ['面包', 'mianbao']], [ice, ['冰淇淋', 'bingqilin']]] },
    { says: says.taste,
      fits: [{ text: '味道非常好，谢谢。', meaning: 'It tastes very good, thanks.', sets: good }, { text: '稍微有点苦。', meaning: 'It’s a little bitter.', sets: bad }],
      misses: [{ text: '我坐地铁来的。', meaning: 'I came by subway.', instead: 'How did you get here?' }, { text: '晚上九点关门。', meaning: 'It closes at nine in the evening.', instead: 'When does it close?' }],
      built: [
        { sets: good, text: '味道很好，谢谢。', meaning: 'It tastes good, thanks.', pieces: [{ text: '味道', meaning: 'the taste' }, { text: '很', meaning: 'very', others: [['都', 'all'], ['也', 'too']] }, { text: '好', meaning: 'good' }, { text: '谢谢', meaning: 'thanks' }] },
        { sets: bad, text: '太苦了。', meaning: 'It’s too bitter.', pieces: [{ text: '太', meaning: 'too', others: [['大', 'big']] }, { text: '苦', meaning: 'bitter' }, { text: '了', meaning: 'goes with “too”', others: [['的', '’s, of'], ['吗', 'makes a question']] }] },
      ],
      words: [[bad, ['苦', '烫', '冷', '不好', 'ku']], [good, ['好', '喜欢', '香', '不错', 'hao']]] },
    { says: says.back,
      fits: [{ text: '明天我一定来。', meaning: 'I’ll definitely come tomorrow.', sets: yes }, { text: '看情况再说吧。', meaning: 'We’ll see how it goes.', sets: no }],
      misses: [{ text: '就我一个人。', meaning: 'It’s just me.', instead: 'How many are you?' }, { text: '我昨天没来。', meaning: 'I didn’t come yesterday.', instead: 'Were you here yesterday?' }],
      built: [
        { sets: yes, text: '我明天一定来。', meaning: 'I’ll definitely come tomorrow.', pieces: [{ text: '我', meaning: 'I' }, { text: '明天', meaning: 'tomorrow', others: [['昨天', 'yesterday']] }, { text: '一定', meaning: 'definitely' }, { text: '来', meaning: 'come', others: [['去', 'go']] }] },
        { sets: no, text: '我还不知道。', meaning: 'I don’t know yet.', pieces: [{ text: '我', meaning: 'I' }, { text: '还', meaning: 'still' }, { text: '不', meaning: 'not', others: [['没', 'did not'], ['别', 'don’t!']] }, { text: '知道', meaning: 'know' }] },
      ],
      words: [[no, ['不', '看情况', '再说', 'bu']], [yes, ['来', '一定', '好', 'lai', 'hao']]] },
  ],
}

export const TALKS: readonly Talk[] = [spanish, arabic, mandarin]
export const PRICES: Record<string, number> = { coffee: 4, tea: 3, chocolate: 5 }
