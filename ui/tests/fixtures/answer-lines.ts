import type { LinesToPick, SuggestedReply, WordKind, WordsToBuild } from '../../src/generated/contracts'
import { word, wordsToBuild, type Entry } from './words-to-build'

/** Lines and words to answer an offer of something to eat or drink, for tests and previews. The model that plays the
 * partners wrote them; see docs/notes/town-game-transition/answering-without-a-microphone. */
type Said = readonly [text: string, meaning: string, romanized?: string]
const pick = (fits: readonly Said[], misses: readonly (readonly [Said, string])[]): LinesToPick => {
  const line = ([text, meaning, romanized]: Said, instead: string | null) => ({ text, meaning, romanized: romanized ?? null, answers: instead === null, instead })
  const [first, second] = fits, [third, fourth] = misses
  return { lines: [line(third[0], third[1]), line(first, null), line(fourth[0], fourth[1]), line(second, null)] }
}

export const ANSWER_LINES: Record<string, { pick: LinesToPick; build: WordsToBuild }> = {
  spanish: {
    pick: pick([['Un café americano, por favor.', 'A coffee, please.'], ['Prefiero un chocolate bien caliente.', 'I’d rather have a really hot chocolate.']],
      [[['Es café de aquí, local.', 'It is coffee from around here.'], 'Where does the coffee come from?'], [['El café cierra a las ocho.', 'The café closes at eight.'], 'When does the café close?']]),
    build: wordsToBuild({
      marks: ['….', '¿…?', ','],
      ideas: [
        'Con leche, por favor | With milk, please',
        'No quiero azúcar hoy | I do not want sugar today',
        'Me gusta el chocolate caliente | I like hot chocolate',
        '¿Tienes un pan dulce? | Do you have a sweet bread?',
      ],
      doing: [
        'querer | to want > quiero | I want · quieres | you want · quiere | he, she wants · queremos | we want · quieren | they, you all want · querer | to want < quise | I wanted · quisiste | you wanted · quiso | he, she wanted · quisimos | we wanted · quisieron | they, you all wanted >> querré | I will want · querrás | you will want · querrá | he, she will want · querremos | we will want · querrán | they, you all will want',
        'tener | to have > tengo | I have · tienes | you have · tiene | he, she has · tenemos | we have · tienen | they, you all have · tener | to have < tuve | I had · tuviste | you had · tuvo | he, she had · tuvimos | we had · tuvieron | they, you all had >> tendré | I will have · tendrás | you will have · tendrá | he, she will have · tendremos | we will have · tendrán | they, you all will have',
        'me gusta | I like > me gusta | I like (one) · te gusta | you like (one) · le gusta | he, she likes (one) · nos gusta | we like (one) · les gusta | they, you all like (one) · me gustan | I like (several) · te gustan | you like (several) · le gustan | he, she likes (several) · nos gustan | we like (several) · les gustan | they, you all like (several) · gustar | to like < me gustó | I liked (one) · te gustó | you liked (one) · le gustó | he, she liked (one) · nos gustó | we liked (one) · les gustó | they, you all liked (one) · me gustaron | I liked (several) · te gustaron | you liked (several) · le gustaron | he, she liked (several) · nos gustaron | we liked (several) · les gustaron | they, you all liked (several) >> me gustará | I will like (one) · te gustará | you will like (one) · le gustará | he, she will like (one) · nos gustará | we will like (one) · les gustará | they, you all will like (one) · me gustarán | I will like (several) · te gustarán | you will like (several) · le gustarán | he, she will like (several) · nos gustarán | we will like (several) · les gustarán | they, you all will like (several)',
        'ser | to be > soy | I am · eres | you are · es | he, she, it is · somos | we are · son | they, you all are · ser | to be < fui | I was · fuiste | you were · fue | he, she, it was · fuimos | we were · fueron | they, you all were >> seré | I will be · serás | you will be · será | he, she, it will be · seremos | we will be · serán | they, you all will be',
        'preferir | to prefer > prefiero | I prefer · prefieres | you prefer · prefiere | he, she, it prefers · preferimos | we prefer · prefieren | they, you all prefer · preferir | to prefer < preferí | I preferred · preferiste | you preferred · prefirió | he, she, it preferred · preferimos | we preferred · prefirieron | they, you all preferred >> preferiré | I will prefer · preferirás | you will prefer · preferirá | he, she, it will prefer · preferiremos | we will prefer · preferirán | they, you all will prefer',
        'comer | to eat > como | I eat · comes | you eat · come | he, she, you (polite) eats · comemos | we eat · comen | they, you (plural) eat · comer | to eat < comí | I ate · comiste | you ate · comió | he, she, you (polite) ate · comimos | we ate · comieron | they, you (plural) ate >> comeré | I will eat · comerás | you will eat · comerá | he, she, you (polite) will eat · comeremos | we will eat · comerán | they, you (plural) will eat',
      ],
      thing: [
        'leche | milk > leche | milk · leches | milks',
        'azúcar | sugar > azúcar | sugar · azúcares | sugars',
        'chocolate | chocolate > chocolate | chocolate · chocolates | chocolates',
        'pan | bread > pan | bread · panes | breads',
        'moneda | coin > moneda | coin · monedas | coins',
      ],
      quality: [
        'caliente | hot > caliente | hot (one) · calientes | hot (several)',
        'dulce | sweet > dulce | sweet (one) · dulces | sweet (several)',
        'hoy | today',
        'lejos | far away',
        'frío | cold > frío | cold (el) · fría | cold (la) · fríos | cold (el, several) · frías | cold (la, several)',
      ],
      small: [
        'con | with > con | with · conmigo | with me · contigo | with you (singular) · consigo | with self',
        'el | the > el | the (el) · la | the (la) · los | the (el, several) · las | the (la, several) · lo | the (neutral)',
        'un | a > un | a (el) · una | a (la) · unos | some (el) · unas | some (la)',
        'yo | I > yo | I · me | me · mí | me (after preposition)',
        'mi | my > mi | my (one) · mis | my (several)',
        'este | this > este | this (el) · esta | this (la) · estos | these (el) · estas | these (la) · esto | this (neutral)',
        'qué | what',
      ],
      phrase: [
        'sí | yes',
        'no | no',
        'por favor | please',
        'gracias | thank you',
      ],
    }),
  },
  arabic: {
    pick: pick([['بدي فنجان قهوة سادة لو سمحت.', 'I want a cup of plain coffee, please.', 'biddī finjān qahwah sādah law samaḥt'], ['ممكن كاسة شاي مع نعنع؟', 'Could I have a glass of tea with mint?', 'mumkin kāsat shāy ma‘ na‘na‘']],
      [[['القهوة هون كتير طيبة.', 'The coffee here is very good.', 'al-qahwah hōn ktīr ṭayyibah'], 'How is the coffee here?'], [['المحل بيفتح من الساعة تمانية الصبح.', 'The place opens at eight in the morning.', 'al-maḥall byiftaḥ min al-sā‘ah tamānyah al-ṣubḥ'], 'When does it open?']]),
    build: wordsToBuild({
      marks: ['….', '…؟', '،'],
      ideas: [
        'تِفَضَّل، بِدِّي قَهْوِة سُخْنِة. | Here you go, I want a hot coffee.',
        'لَا، بِدِّي شُوكُولَاتَة بَارِدِة. | No, I want a cold chocolate.',
        'أَنَا بِحِبّ هَادَا الخُبْز الحِلُو. | I like this sweet bread.',
        'فِي شَاي مَع حَلِيب هُون؟ | Is there tea with milk here?',
      ],
      doing: [
        'شِرِب | shirib | to drink > عَم بَشْرَب | ‘am bashrab | I am drinking · عَم تِشْرَب | ‘am tishrab | you (man), she is drinking · عَم تِشْرَبِي | ‘am tishrabī | you (woman) is drinking · عَم يِشْرَب | ‘am yishrab | he is drinking · عَم نِشْرَب | ‘am nishrab | we are drinking · عَم تِشْرَبُوا | ‘am tishrabū | you (plural) are drinking · عَم يِشْرَبُوا | ‘am yishrabū | they are drinking · شِرِب | shirib | to drink < شَرِبْت | sharibt | I, you (man) drank · شَرِبْتِ | sharibti | you (woman) drank · شِرِب | shirib | he drank · شِرْبَت | shirbat | she drank · شَرِبْنَا | sharibnā | we drank · شَرِبْتُوا | sharibtū | you (plural) drank · شِرْبُوا | shirbū | they drank >> رَح أَشْرَب | raḥ ashrab | I will drink · رَح تِشْرَب | raḥ tishrab | you (man), she will drink · رَح تِشْرَبِي | raḥ tishrabī | you (woman) will drink · رَح يِشْرَب | raḥ yishrab | he will drink · رَح نِشْرَب | raḥ nishrab | we will drink · رَح تِشْرَبُوا | raḥ tishrabū | you (plural) will drink · رَح يِشْرَبُوا | raḥ yishrabū | they will drink',
        'أَكَل | akal | to eat > عَم بَاكُل | ‘am bākul | I am eating · عَم تَاكُل | ‘am tākul | you (man), she is eating · عَم تَاكْلِي | ‘am tāklī | you (woman) is eating · عَم يَاكُل | ‘am yākul | he is eating · عَم نَاكُل | ‘am nākul | we are eating · عَم تَاكْلُوا | ‘am tāklū | you (plural) are eating · عَم يَاكْلُوا | ‘am yāklū | they are eating · أَكَل | akal | to eat < أَكَلْت | akalt | I, you (man) ate · أَكَلْتِ | akalti | you (woman) ate · أَكَل | akal | he ate · أَكَلَت | akalat | she ate · أَكَلْنَا | akalnā | we ate · أَكَلْتُوا | akaltū | you (plural) ate · أَكَلُوا | akalū | they ate >> رَح آكُل | raḥ ākul | I will eat · رَح تَاكُل | raḥ tākul | you (man), she will eat · رَح تَاكْلِي | raḥ tāklī | you (woman) will eat · رَح يَاكُل | raḥ yākul | he will eat · رَح نَاكُل | raḥ nākul | we will eat · رَح تَاكْلُوا | raḥ tāklū | you (plural) will eat · رَح يَاكْلُوا | raḥ yāklū | they will eat',
        'بِدِّي | biddī | I want > بِدِّي | biddī | I want · بِدَّك | biddak | you want (man) · بِدِّك | biddik | you want (woman) · بِدُّه | bidduh | he wants · بِدَّهَا | biddahā | she wants · بِدِّنَا | biddinā | we want · بِدِّكُن | biddikun | you want (several) · بِدِّهُن | biddihun | they want · بِدّ | bidd | to want < كَان بِدِّي | kān biddī | I wanted · كَان بِدَّك | kān biddak | you wanted (man) · كَان بِدِّك | kān biddik | you wanted (woman) · كَان بِدُّه | kān bidduh | he wanted · كَان بِدَّهَا | kān biddahā | she wanted · كَان بِدِّنَا | kān biddinā | we wanted · كَان بِدِّكُن | kān biddikun | you wanted (several) · كَان بِدِّهُن | kān biddihun | they wanted >> رَاح يِكُون بِدِّي | rāḥ yakūn biddī | I will want · رَاح يِكُون بِدَّك | rāḥ yakūn biddak | you will want (man) · رَاح يِكُون بِدِّك | rāḥ yakūn biddik | you will want (woman) · رَاح يِكُون بِدُّه | rāḥ yakūn bidduh | he will want · رَاح يِكُون بِدَّهَا | rāḥ yakūn biddahā | she will want · رَاح يِكُون بِدِّنَا | rāḥ yakūn biddinā | we will want · رَاح يِكُون بِدِّكُن | rāḥ yakūn biddikun | you will want (several) · رَاح يِكُون بِدِّهُن | rāḥ yakūn biddihun | they will want',
        'بِحِبّ | biḥibb | to like/love > بِحِبّ | biḥibb | I love · بِتِحِبّ | bitiḥibb | you love (man) · بِتِحِبِّي | bitiḥibbī | you love (woman) · بِيِحِبّ | biyiḥibb | he loves · بِتِحِبّ | bitiḥibb | she loves · بِنِحِبّ | biniḥibb | we love · بِتِحِبُّوا | bitiḥibbū | you love (several) · بِيِحِبُّوا | biyiḥibbū | they love · حَبّ | ḥabb | to love < حَبِّيت | ḥabbayt | I, you loved (man) · حَبِّيتِي | ḥabbaytī | you loved (woman) · حَبّ | ḥabb | he loved · حَبِّت | ḥabbat | she loved · حَبِّينَا | ḥabbaynā | we loved · حَبِّيتُوا | ḥabbaytū | you loved (several) · حَبُّوا | ḥabbū | they loved >> رَاح أِحِبّ | rāḥ aḥibb | I will love · رَاح تِحِبّ | rāḥ tiḥibb | you will love (man) · رَاح تِحِبِّي | rāḥ tiḥibbī | you will love (woman) · رَاح يِحِبّ | rāḥ yiḥibb | he will love · رَاح تِحِبّ | rāḥ tiḥibb | she will love · رَاح نِحِبّ | rāḥ niḥibb | we will love · رَاح تِحِبُّوا | rāḥ tiḥibbū | you will love (several) · رَاح يِحِبُّوا | rāḥ yiḥibbū | they will love',
      ],
      thing: [
        'قَهْوِة | qahwah | coffee > قَهْوِة | qahwah | coffee (one) · قَهَاوِي | qahāwī | coffees (many) · القَهْوِة | al-qahwah | the coffee',
        'شَاي | shāy | tea > شَاي | shāy | tea (one) · شَايَات | shāyāt | teas (many) · الشَّاي | al-shāy | the tea',
        'شُوكُولَاتَة | shūkūlātah | chocolate > شُوكُولَاتَة | shūkūlātah | chocolate (one) · شُوكُولَاتَات | shūkūlātāt | chocolates (many) · الشُّوكُولَاتَة | al-shūkūlātah | the chocolate',
        'خُبْز | khubz | bread > خُبْز | khubz | bread (one) · خُبْزَات | khubzāt | breads (many) · الخُبْز | al-khubz | the bread',
        'حَلِيب | ḥalīb | milk > حَلِيب | ḥalīb | milk (one) · الحَلِيب | al-ḥalīb | the milk',
      ],
      quality: [
        'سُخْن | sukhn | hot > سُخْن | sukhn | hot (a man/thing) · سُخْنِة | sukhnah | hot (a woman/thing) · سُخْنِين | sukhnīn | hot (several) · السُّخْن | al-sukhn | the hot (el) · السُّخْنِة | al-sukhnah | the hot (la)',
        'بَارِد | bārid | cold > بَارِد | bārid | cold (a man/thing) · بَارِدِة | bāridah | cold (a woman/thing) · بَارِدِين | bāridīn | cold (several) · البَارِد | al-bārid | the cold (el) · البَارِدِة | al-bāridah | the cold (la)',
        'حِلُو | ḥilū | sweet > حِلُو | ḥilū | sweet (a man/thing) · حِلْوِة | ḥilwah | sweet (a woman/thing) · حِلْوِين | ḥilwīn | sweet (several) · الحِلُو | al-ḥilū | the sweet (el) · الحِلْوِة | al-ḥilwah | the sweet (la)',
        'هُون | hūn | here',
        'كْتِير | ktīr | very/much > كْتِير | ktīr | much (a man/thing) · كْتِيرِة | ktīrah | much (a woman/thing) · كْتِيرِين | ktīrīn | many (several) · الكْتِير | al-ktīr | the much',
      ],
      small: [
        'شُو | shū | what',
        'فِي | fī | there is > فِي | fī | there is · فِيّي | fīyyī | in me · فِيك | fīk | in you (man) · فِيكي | fīkī | in you (woman) · فِيه | fīh | in him · فِيهَا | fīhā | in her · فِينَا | fīnā | in us · فِيكُن | fīkun | in you (several) · فِيهُن | fīhun | in them',
        'مَع | ma‘ | with > مَعِي | ma‘ī | with me · مَعَك | ma‘ak | with you (man) · مَعِك | ma‘ik | with you (woman) · مَعُو | ma‘ū | with him · مَعْهَا | ma‘hā | with her · مَعْنَا | ma‘nā | with us · مَعْكُن | ma‘kun | with you (several) · مَعْهُن | ma‘hun | with them',
        'هَادَا | hādā | this > هَادَا | hādā | this (man/thing) · هَادِي | hādī | this (woman/thing) · هَدُول | hadūl | these (several)',
        'أَنَا | anā | I > أَنَا | anā | I · إِحْنَا | iḥnā | we · إِنْتَ | inta | you (man) · إِنْتِ | inti | you (woman) · إِنْتُو | intū | you (several) · هُوِّ | huwwi | he · هِيِّ | hiyyi | she · هِنِّ | hinni | they',
      ],
      phrase: [
        'تِفَضَّل | tifaḍḍal | please/here',
        'لَا | lā | no',
        'نَعَم | na‘am | yes',
        'شُكْرًا | shukran | thank you',
      ],
    }),
  },
  mandarin: {
    pick: pick([['给我来杯热咖啡。', 'A cup of hot coffee for me.', 'gěi wǒ lái bēi rè kāfēi'], ['我要一杯热巧克力。', 'I want a cup of hot chocolate.', 'wǒ yào yì bēi rè qiǎokèlì']],
      [[['我在这里等朋友。', 'I’m waiting for a friend here.', 'wǒ zài zhèlǐ děng péngyou'], 'What are you doing here?'], [['这里的咖啡很好喝。', 'The coffee here is good.', 'zhèlǐ de kāfēi hěn hǎohē'], 'How is the coffee here?']]),
    build: wordsToBuild({
      marks: ['…。', '…？', '，'], spaced: false,
      ideas: [
        '好的，我要面包。 | Okay, I want bread.',
        '我不要西红柿。 | I don’t want tomatoes.',
        '我喜欢吃冰淇淋。 | I like to eat ice cream.',
        '今天有面包吗？ | Is there bread today?',
      ],
      doing: [
        '要 | yào | to want > 想要 | xiǎngyào | I, you, he, she, we, they want · 要 | yào | I, you, he, she, we, they want · 不要 | bùyào | I, you, he, she, we, they do not want · 要 | yào | to want < 想要了 | xiǎngyào le | I, you, he, she, we, they wanted · 没想要 | méi xiǎngyào | I, you, he, she, we, they did not want >> 想要 | xiǎngyào | I, you, he, she, we, they will want · 要 | yào | I, you, he, she, we, they will want',
        '吃 | chī | to eat > 在吃 | zài chī | I, you, he, she, we, they are eating · 吃 | chī | I, you, he, she, we, they eat · 不吃 | bù chī | I, you, he, she, we, they do not eat · 吃 | chī | to eat < 吃了 | chī le | I, you, he, she, we, they ate · 没吃 | méi chī | I, you, he, she, we, they did not eat >> 要吃 | yào chī | I, you, he, she, we, they will eat · 会吃 | huì chī | I, you, he, she, we, they will eat',
        '喜欢 | xǐhuan | to like > 喜欢 | xǐhuan | I, you, he, she, we, they like · 不喜欢 | bù xǐhuan | I, you, he, she, we, they do not like · 喜欢 | xǐhuan | to like < 喜欢过 | xǐhuan guo | I, you, he, she, we, they liked (before) · 以前喜欢 | yǐqián xǐhuan | I, you, he, she, we, they liked · 不喜欢了 | bù xǐhuan le | I, you, he, she, we, they no longer like >> 会喜欢 | huì xǐhuan | I, you, he, she, we, they will like',
        '有 | yǒu | to have > 有 | yǒu | I, you, he, she, it, we, they have · 没有 | méi yǒu | I, you, he, she, it, we, they do not have · 有 | yǒu | to have < 有了 | yǒu le | I, you, he, she, it, we, they had · 没有 | méi yǒu | I, you, he, she, it, we, they did not have >> 会有 | huì yǒu | I, you, he, she, it, we, they will have · 不会有 | bù huì yǒu | I, you, he, she, it, we, they will not have',
        '写 | xiě | to write > 写 | xiě | I, you, he, she, it, we, they write · 在写 | zài xiě | I, you, he, she, it, we, they are writing · 不写 | bù xiě | I, you, he, she, it, we, they do not write · 写 | xiě | to write < 写了 | xiě le | I, you, he, she, it, we, they wrote · 没写 | méi xiě | I, you, he, she, it, we, they did not write >> 要写 | yào xiě | I, you, he, she, it, we, they will write · 会写 | huì xiě | I, you, he, she, it, we, they will write (can write) · 不写 | bù xiě | I, you, he, she, it, we, they will not write',
      ],
      thing: [
        '面包 | miànbāo | bread',
        '西红柿 | xīhóngshì | tomato',
        '冰淇淋 | bīngqílín | ice cream',
        '黑板 | hēibǎn | blackboard',
        '水 | shuǐ | water',
      ],
      quality: [
        '好 | hǎo | good',
        '今天 | jīntiān | today',
        '明天 | míngtiān | tomorrow',
        '这 | zhè | this > 这 | zhè | this · 这些 | zhèxiē | these',
        '那 | nà | that > 那 | nà | that · 那些 | nàxiē | those',
      ],
      small: [
        '我 | wǒ | I > 我 | wǒ | I · 我们 | wǒmen | we',
        '不 | bù | not',
        '吗 | ma | question particle',
        '和 | hé | and',
        '什么 | shénme | what',
      ],
      phrase: [
        '好的 | hǎo de | okay',
        '谢谢 | xièxie | thank you',
        '对不起 | duìbuqǐ | sorry',
      ],
    }),
  },
}

/** What the same model wrote for somebody who has only just begun, who gets one to three words in a line. */
export const FIRST_LINES: Record<string, LinesToPick> = {
  arabic: pick([['إِي، هَادَا أَنَا.', 'Yes, this is me.', 'Ī, hādā anā.'], ['مَا بَعْرِف كِيف.', 'I do not know how.', 'Mā ba‘rif kīf.']],
    [[['عَم بَمْشِي هُون.', 'I am walking here.', '‘Am bamshī hūn.'], 'What are you doing here?'], [['هَادِي ضَيْعَة صْغِيرَة.', 'This is a small village.', 'Hādī ḍay‘ah ṣghīrah.'], 'What is the village like?']]),
}

/** What lies there besides those, where somebody gets as many words as there can be. */
const MORE: Record<string, Partial<Record<WordKind, readonly Entry[]>>> = {
  spanish: {
    doing: ['estar | to be (how, where) > estoy | I am · estás | you are · está | he, she, it is', 'poder | can > puedo | I can · puedes | you can', 'venir | to come > vengo | I come · vienes | you come', 'trabajar | to work > trabajo | I work · trabajas | you work'],
    thing: ['agua | water', 'chocolate caliente | hot chocolate', 'mesa | table > mesa | table · mesas | tables', 'cuchara | spoon', 'servilleta | napkin'],
    quality: ['mañana | tomorrow', 'aquí | here', 'muy | very', 'despacio | slowly', 'demasiado | too much'],
    small: ['tu | your > tu | your (one) · tus | your (several)', 'y | and', 'pero | but'],
    phrase: ['hola | hello', 'buenos días | good morning', 'perdón | sorry', 'claro que sí | of course', 'hasta luego | see you later'],
  },
  arabic: {
    doing: ['إِجَا | ijā | to come > بِيجِي | biyijī | he comes · بْتِيجِي | btījī | she comes', 'فِيِّي | fiyyī | I can', 'عِنْدِي | ‘indī | I have > عِنْدِي | ‘indī | I have · عِنْدَك | ‘indak | you have (man)', 'اِشْتَغَل | ishtaghal | to work'],
    thing: ['مَيّ | mayy | water', 'سُكَّر | sukkar | sugar', 'طَاوْلِة | ṭāwlih | table', 'مَعْلَقَة | ma‘la’ah | spoon'],
    quality: ['هَلَّأ | halla’ | now', 'بُكْرَا | bukrā | tomorrow', 'عَلَى مَهْل | ‘alā mahl | slowly', 'طَيِّب | ṭayyib | good, tasty'],
    small: ['وَ | wa | and', 'بَسّ | bass | but, only', 'بِدُون | bidūn | without', 'وِين | wēn | where'],
    phrase: ['مَرْحَبَا | marḥabā | hello', 'صَبَاح الخِير | ṣabāḥ il-khēr | good morning', 'آسِف | āsif | sorry', 'أَكِيد | akīd | of course', 'مَعَ السَّلَامِة | ma‘ is-salāmih | goodbye'],
  },
}
/** The first word of every other line to pick from, as something that was looked up earlier in the talk: such a line is put
 * together in another way than one of which nothing is known, and has to look the same. */
export const knownWords = (language: string): SuggestedReply[] => (ANSWER_LINES[language]?.pick.lines ?? []).filter((_, nth) => nth % 2 === 1).map(({ text }) => {
  const [first] = /[\p{L}\p{M}]+/u.exec(text)!
  return { text: first, segments: [{ start: 0, end: first.length, kind: 'gloss', gloss: 'looked up before' }] }
})
/** As many words as somebody can get, eight to ten of every kind, for looking at whether they have room. */
export const everyWord = (language: string): WordsToBuild => {
  const { build } = ANSWER_LINES[language]
  return { ...build, words: [...build.words, ...Object.entries(MORE[language] ?? {}).flatMap(([kind, entries]) => entries.map(entry => word(kind as WordKind, entry)))] }
}
