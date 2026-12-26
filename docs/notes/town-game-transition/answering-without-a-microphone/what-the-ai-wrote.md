# What the AI wrote

- **Status:** Record of one try, 2026-12-25. It belongs to [the design](../14-answering-without-a-microphone.md).
- **Written by** `google/gemini-3-flash-preview`, the model that plays the villagers, through the project's local server: 24 moments in Mexican
  Spanish, Levantine, Mandarin and Irish. Nothing in it was corrected.
- **Read by** another AI that got the lines mixed and without a word on which should fit. No speaker has read them.

What somebody says to the learner is real where it comes from the recorded talks (five lines in Spanish, three in Levantine). The model wrote the rest.

## The two instructions

**To pick from:**

> A learner of {language} is in a conversation and answers by choosing one of four lines. You write the four. Every line is something people really say, in {language} and in its own writing system. Length: three to six words.
>
> fitting: two lines that answer what has just been said. They say different things, so that there is a real choice about what happens next. Where something is offered or asked for, each takes something else.
>
> not_fitting: two lines that are just as correct and natural, and answer a different question. First decide which question that is. Take up a word or a subject of this conversation, so that somebody who has only caught single words could fall for them. But whoever has understood what was just said must see at once that they are no answer to it: not a part of an answer, not a wish about the same thing, not a polite change of subject.
>
> All four are about equally long and have the same tone, so that nothing gives away which kind they are.

**To build with:**

> A learner of {language} is in a conversation and answers by putting a line together out of words that lie in front of them. You write two lines they could build. Every line is something people really say, in {language} and in its own writing system. Length: three to six words.
>
> Both answer what has just been said. They say different things, so that there is a real choice about what happens next. Where something is offered or asked for, each takes something else.
>
> pieces: the line cut into the pieces somebody would put together, in order: single words, and only fixed expressions whole. Leave no word out, and leave out all punctuation.
>
> others: for one to three pieces of each line, two other forms of the same word that would be wrong in this very place: another person, number, gender, time or case, whatever this language changes. Only forms that exist. In a language whose words do not change, take small words that learners confuse in this place, such as another counting word or particle. For all other pieces leave the list empty.

## The lines

✓ fits, ✗ does not. Where the reader saw it differently it says so. In brackets, the other forms of a word.

### Spanish (Mexico)

**Buenos días. Bienvenido al café. ¿Qué te gustaría tomar: café, té o chocolate?**

- ✓ Un café americano, por favor. *An Americano coffee, please.*
- ✓ Prefiero un chocolate bien caliente. *I prefer a very hot chocolate.*
- ✗ Me gusta tomarlo sin azúcar. *I like to drink it without sugar.* Answers: How do you like to drink your coffee?
- ✗ El café cierra a las ocho. *The cafe closes at eight.* Answers: What time does the cafe close today?
- ⌷ Quiero (Queremos, Quieren) · un (una) · café · negro (negra) · por favor
- ⌷ Dame (Danos, Dales) · un · chocolate · con (sin, also right) · leche

**Aquí tienes tu café. Son cuatro monedas, gracias. ¿Lo quieres con leche o con azúcar?**

- ✓ Solo con un poco de leche. *Just with a little bit of milk.*
- ✓ Lo prefiero con mucha azúcar. *I prefer it with a lot of sugar.*
- ✗ Tiene un aroma muy fuerte. *It has a very strong aroma.* Answers: How do you like the flavor of the coffee beans?
- ✗ Son monedas de mi país. *They are coins from my country.* Answers: Where did you get those coins?
- ⌷ Solo · con · un (una, unos) · poco (poca) · de · leche
- ⌷ Lo (La, Los) · prefiero (prefieres, prefieren) · con · mucha (mucho, also right) · azúcar

**Me alegra mucho que te guste. ¿Qué tal sabe el café hoy?**

- ✓ Está muy rico y suave. *It is very delicious and smooth.*
- ✓ Sabe un poco fuerte todavía. *It tastes a bit strong still.*
- ✗ Hoy cerramos a las ocho. *Today we close at eight.* Answers: What time does the café close today?
- ✗ El café lo hizo Manuel. *Manuel made the coffee.* Answers: Who made the coffee this morning?
- ⌷ Sabe (Saben, Sabes) · muy · rico (rica, ricos) · gracias
- ⌷ Está (Están, Estoy) · un poco · fuerte (fuertes)

**Las espinas cierran mi café y no puedo salir. ¿Quién eres tú?**

- ✓ Soy un viajero. *I am a traveler.*
- ✓ Me llamo Juan. *My name is Juan.*
- ✗ Está muy rico. *It is very tasty.* Answers: How is the coffee?
- ✗ Hay muchísimas espinas. *There are very many thorns.* Answers: How many thorns are there? **Reader: could pass as an answer.**
- ⌷ Soy (Eres, Somos) · un (una, unos) · amigo (amiga, amigos)
- ⌷ Traigo (Traes, Traen) · ayuda

**Hola. Bienvenido a mi tienda. ¿Qué estás buscando hoy?**

- ✓ Busco una canasta de mimbre. *I am looking for a wicker basket.*
- ✓ Solo quiero un pan dulce. *I just want a sweet bread.*
- ✗ La tienda está a la vuelta. *The shop is around the corner.* Answers: Where is the shop located?
- ✗ Mi hermano me está buscando. *My brother is looking for me.* Answers: Who is looking for you?
- ⌷ Busco (Buscas, Buscamos) · una (un, unas) · canasta · de · mimbre
- ⌷ Quiero (Quieren, Queremos) · dos · tazas (taza, tazos) · de · café

**Ayer llovió toda la tarde y me puse a cocinar una sopa, pero me quedó fatal porque olvidé la sal. ¿Qué haces tú cuando llueve?**

- ✓ Yo prefiero leer un libro y tomar un café caliente mientras escucho la lluvia. *I prefer to read a book and drink a hot coffee while I listen to the rain.*
- ✓ Normalmente aprovecho para ver una película en la sala con una manta muy cómoda. *I usually take the opportunity to watch a movie in the living room with a very comfortable blanket.* **Fault: 'manta' is the Spain word for a blanket; in Mexico it is 'cobija'.**
- ✗ La sopa se me quemó un poco porque me distraje viendo los rayos afuera. *The soup burned a little bit because I got distracted watching the lightning outside.* Answers: What happened to the soup you were making? **Reader: could pass as an answer.**
- ✗ Solo tienes que ponerle una pizca de sal para que el sabor quede perfecto. *You only have to add a pinch of salt so that the flavor turns out perfect.* Answers: How much salt should I add to the recipe? **Reader: could pass as an answer.**
- ⌷ Yo · prefiero (prefieres, preferimos) · leer · un libro · porque · el sonido · de la lluvia · me relaja (te relaja, also right, me relajó)
- ⌷ Me gusta (Te gusta, Me gustan) · ver · películas · y · comer · palomitas · con mucha (con muchos) · mantequilla · en mi casa

### Arabic (Levantine)

**أَهْلًا وَسَهْلًا فِيكْ بِالْمَقْهَى. شُو بِدَّكْ تِشْرَبْ؟ فِيهْ قَهْوَة، شَاي، أَوْ شُوكُولَاتَة.**

- ✓ بِدِّي فِنْجَان قَهْوَة مَع سُكَّر *I want a cup of coffee with sugar.*
- ✓ مُمْكِن كَاسِة شَاي لَو سَمَحِت *Could I have a glass of tea please?*
- ✗ الْقَهْوَة كْتِير طَيِّبَة بِهَاد الْمَحَل *The coffee is very good in this shop.* Answers: How do you find the coffee here? **Reader: could pass as an answer.**
- ✗ عَم بِنْتِظِر صَاحْبِي بِالْمَقْهَى هَلَّأ *I am waiting for my friend in the cafe now.* Answers: What are you doing at the cafe?
- ⌷ بِدِّي (بِدَّك, بِدُّه) · فِنْجَان · قَهْوَة · سَادَة · لَوْ سَمَحْت (لَوْ سَمَحْتِي)
- ⌷ مُمْكِن · كَاسَة (كَاسَات) · شَاي · مَع · مَرْمَرِيَّة

**تْفَضَّلْ، هَيْ القَهْوَة. الْحِسَابْ أَرْبَع لِيرَاتْ، يِسْلَمُو. بِدَّكْ القَهْوَة مَعْ حَلِيبْ أَوْ سُكَّرْ؟**

- ✓ بِدّي إيّاها سادة، بْدُون سُكَّر *I want it plain, without sugar.*
- ✓ بِدّي شْوَيّة حَلِيب لَو سَمَحِت *I want a little milk, please.*
- ✗ هَيْ القَهْوَة كْتِير طَيّبِة هُون *This coffee is very delicious here.* Answers: How do you like the taste of the coffee here?
- ✗ الْحِسَابْ كَانْ أَرْبَع لِيرَات بَسّ *The bill was only four liras.* Answers: How much was the bill for the coffee?
- ⌷ بِدِّي (بِدَّك, بِدُّه) · القَهْوَة · مَعْ · سُكَّرْ · بَسّ
- ⌷ مُمْكِنْ · حَلِيبْ · وُ (أَوْ) · سُكَّرْ · لَوْ سَمَحْت (لَوْ سَمَحْتِي)

**أَنَا مَبْسُوطْ لِأَنَّكْ عِنْدِي. كِيفْ الطَّعْمَة؟**

- ✓ كتير طيبة، يسلموا إيديك *It is very delicious, bless your hands.*
- ✓ بصراحة، بدها شوية حليب *To be honest, it needs a little milk.*
- ✗ المحل قريب من بيتي *The place is near my house.* Answers: How did you find the location of the cafe?
- ✗ لأنه الجو اليوم كتير حلو *Because the weather today is very beautiful.* Answers: Why are you happy today?
- ⌷ تِسْلَمْ (تِسْلَمِي, تِسْلَمُوا) · الطَّعْمَة · كْتِيرْ · طَيِّبَة (طَيِّبْ, طَيِّبِينْ) · مَعْ · حَلِيبْ
- ⌷ شُكْرًا · بَسّ · بَدِّي (بَدَّكْ, بَدُّه) · شْوَيِّة · سِكَّرْ · كَمَانْ

**الشوك سكر المحل وما بقدر أطلع، مين إنت؟**

- ✓ أنا جارك الجديد *I am your new neighbor*
- ✓ واحد بدو يساعدك *Someone who wants to help you*
- ✗ المحل مسكر اليوم *The shop is closed today* Answers: How is the shop doing?
- ✗ في شوك كتير *There are many thorns* Answers: What is on the ground? **Reader: could pass as an answer.**
- ⌷ أنا · جارك (جاري, جيرانك) · الجديد (الجديدة, الجداد)
- ⌷ بدي (بدك, بده) · أساعدك (نساعدك, ساعدني)

**أهلاً وسهلاً فيك بالمحل، شو عم بتدور على أغراض اليوم؟**

- ✓ بدي سلة صغيرة للخبز لو سمحتي *I want a small basket for bread, please*
- ✓ عم بشوف إذا في فناجين قهوة *I am seeing if there are coffee cups*
- ✗ الحمد لله، اليوم صحتي أحسن بكتير *Praise be to God, today my health is much better* Answers: How is your health today?
- ✗ المحل موجود بأول الشارع على اليمين *The shop is located at the start of the street on the right* Answers: Where is the shop located?
- ⌷ بدي (بدنا, بدك) · خبز · وكمان · سلة · زغيرة (زغير, زغار)
- ⌷ عم · بشوف (بتشوف, بيشوف) · الكاسات (الكاسة, also right) · اللي · هون

**مبارح ضلت تشتي كل النهار، فعملت شوربة بس ما طلعت طيبة لأني نسيت أحط ملح بالمرة. إنت شو بتحب تعمل لما يكون الجو برا مطر؟**

- ✓ أنا بحب أقعد بالبيت وأقرأ كتاب مع فنجان قهوة سخن لما تشتي *I like to stay at home and read a book with a cup of hot coffee when it rains.*
- ✓ بفضل أطبخ أكلة دسمة مثل المقلوبة لأنها بتعطي طاقة وبتدفي لما يكون برد *I prefer to cook a heavy dish like Maqluba because it gives energy and warms you up when it's cold.*
- ✗ دايماً بحط رشة ملح وفلفل أسود وشوية بهارات مشكلة مشان تطلع الشوربة طيبة *I always put a pinch of salt, black pepper, and some mixed spices so the soup turns out delicious.* Answers: How do you usually season your soup to make it taste good? **Reader: could pass as an answer.**
- ✗ مبارح كان الجو مشمس وصافي وما نزل مطر عنا بالمرة بكل المنطقة هون *Yesterday the weather was sunny and clear, and no rain fell at all in our entire area here.* Answers: How was the weather yesterday in your city?
- ⌷ أنا · بحب (بتحب, بيحبوا) · أشرب · قهوة · سخنة (سخن) · وأقرأ · كتاب · لما · تشتي الدنيا بره
- ⌷ بفضل (بتفضل) · أطبخ · أكلة · جديدة (جديد) · بالمطبخ · بس · ما بنسى (ما نسيت) · الملح · متلك يا مارتا

### Mandarin (Mainland China, simplified characters)

**欢迎光临，想喝点儿什么？咖啡、茶还是热巧克力？**

- ✓ 我要一杯冰美式。 *I want a cup of iced Americano.*
- ✓ 来一壶热红茶吧。 *Let's have a pot of hot black tea.*
- ✗ 我不喜欢加太多糖。 *I don't like adding too much sugar.* Answers: How do you usually drink your coffee?
- ✗ 这包咖啡豆多少钱？ *How much is this bag of coffee beans?* Answers: What is the price of the coffee beans?
- ⌷ 我 (我们, 你) · 要 (想, 给) · 一杯 (一瓶, 一碗) · 咖啡
- ⌷ 请 · 给 (找, 送) · 我 · 热巧克力 (冰水, also right, 绿茶, also right)

**一共是四块钱。你想加点牛奶还是加点糖？**

- ✓ 麻烦帮我加点牛奶。 *Please add some milk for me.*
- ✓ 我什么都不想加。 *I don't want to add anything.*
- ✗ 一共是四个朋友。 *There are four friends in total.* Answers: How many people are coming with you?
- ✗ 我想吃点甜的东西。 *I want to eat something sweet.* Answers: What do you want to eat?
- ⌷ 我 (你, 他) · 想 · 加 · 一点 (一点儿, also right) · 牛奶
- ⌷ 请 · 给 · 我 · 两 (二) · 块 (个, also right, 张) · 糖

**很高兴你能再次光临。今天的咖啡味道怎么样？**

- ✓ 味道非常香浓。 *The flavor is very rich and aromatic.*
- ✓ 感觉稍微有点苦。 *It feels a little bit bitter.*
- ✗ 我每周都来两次。 *I come here twice every week.* Answers: How often do you come to this cafe?
- ✗ 再给我一个蛋糕。 *Give me another piece of cake.* Answers: What else would you like to order?
- ⌷ 味道 · 非常 (太, 更) · 不错 (不对)
- ⌷ 请 · 给 · 我 (你, 他) · 一点 (一个) · 牛奶

**刺挡住了门，你是谁？**

- ✓ 我是路人。 *I am a passerby.*
- ✓ 我是你朋友。 *I am your friend.*
- ✗ 是些木头。 *It is some wood.* Answers: What is blocking the door?
- ✗ 是我的门。 *It is my door.* Answers: Whose door is this?
- ⌷ 我 (你, 他) · 是 (不, 有) · 学生
- ⌷ 来 (去, 回) · 看 (听, 说) · 你 (我, 们)

**欢迎光临，随便看看。今天想买点儿什么？**

- ✓ 我想买两个面包。 *I want to buy two loaves of bread.*
- ✓ 这个篮子多少钱？ *How much is this basket?*
- ✗ 我正在打扫商店。 *I am currently cleaning the shop.* Answers: What are you doing here?
- ✗ 篮子里有很多杯子。 *There are many cups in the basket.* Answers: What is in the basket?
- ⌷ 我 (你, 他) · 想 · 买 (卖) · 两个 (两只, 两本) · 面包
- ⌷ 这个 (那个, also right) · 杯子 · 多少 · 钱

**昨天下午下了一整场雨，我煮了锅汤，结果忘了放盐，特别难喝。你那边下雨的时候，一般喜欢做点什么呢？**

- ✓ 我这儿下雨的时候喜欢看电影，顺便点一份好吃的麻辣烫外卖。 *When it rains here I like watching movies and ordering some delicious Malatang takeout.*
- ✓ 如果外面下大雨，我通常会听听音乐，或者在家里读一本好书。 *If it is raining hard outside, I usually listen to music or read a good book at home.*
- ✗ 我会做那种排骨海带汤，但是每次都要花很长时间去准备食材。 *I can make that pork rib and seaweed soup, but it takes a long time to prepare the ingredients every time.* Answers: What kind of soup do you know how to cook? **Reader: is an answer.**
- ✗ 今天的天气非常晴朗，阳光明媚，很适合去公园里散步或者跑步。 *The weather today is very clear and sunny, perfect for going for a walk or a run in the park.* Answers: How is the weather today?
- ⌷ 我这里天气很好，下雨时我喜欢在书房里安静地看书。 **Cut wrongly.**
- ⌷ 我这儿也下雨，我喜欢去厨房尝试做一道新的川菜。 **Cut wrongly.**

### Irish

**Fáilte romhat isteach anseo. Ar mhaith leat caife, tae nó seacláid?**

- ✓ Ba mhaith liom caife, le do thoil. *I would like a coffee, please.*
- ✓ Gheobhaidh mé cupán tae, más é do thoil é. *I will have a cup of tea, if you please.* **Fault: 'Gheobhaidh mé' as an order copies English 'I'll get'; it says I will obtain or fetch it myself.**
- ✗ Is maith liom go leor bainne ann. *I like a lot of milk in it.* Answers: How do you like your coffee?
- ✗ An bhfuil an tae ró-dhaor anseo? *Is the tea too expensive here?* Answers: How much does the drink cost?
- ⌷ Ba mhaith (Is maith) · liom (leat, linn) · caife · le do thoil
- ⌷ Gabh mo leithscéal · an bhfuil (tá) · tae · agat (agam, aige)

**Sin ceithre euro, le do thoil. Ar mhaith leat bainne nó siúcra leis?**

- ✓ Bainne amháin, más é do thoil é. *Just milk, please.*
- ✓ Ní mhaith, go raibh maith agat. *No thanks, I wouldn't like any.* **Fault: unsure, minor: the standard negative of 'Ar mhaith' is 'Níor mhaith'; 'Ní mhaith' is heard in speech.**
- ✗ Tá sé ceithre euro, nach bhfuil? *It is four euros, isn't it?* Answers: How much does the coffee cost? **Fault: 'Tá sé ceithre euro' is ungrammatical: 'tá' cannot take a noun phrase as its predicate.**
- ✗ Tá an bainne sa chuisneoir fós. *The milk is still in the fridge.* Answers: Is there any milk left in the fridge?
- ⌷ Bainne (bhainne) · amháin · le do thoil (le bhur dtoil)
- ⌷ Ní (Nár) · mhaith (maith) · dubh (duibhe) · le do thoil

**Tá áthas orm go bhfuil aoí anseo arís. Cén chaoi a bhfuil an caife inniu?**

- ✓ Tá sé thar a bheith blasta. *It is beyond delicious.*
- ✓ Tá sé beagán ró-láidir domsa. *It is a little too strong for me.*
- ✗ Ólaim dhá chupán gach lá. *I drink two cups every day.* Answers: How often do you drink coffee?
- ✗ Cheannaigh mé é sa siopa. *I bought it in the shop.* Answers: Where did you get that coffee?
- ⌷ Tá (An bhfuil, Níl) · sé (sí, iad) · go hiontach · go raibh maith agat
- ⌷ Is maith (Ba mhaith) · liom (leat, leis) · an (na) · caife · seo

**Tá na deilgne sa bhealach. Ní féidir liom teacht amach. Cé tusa?**

- ✓ Is mise Seán. *I am Seán.*
- ✓ Cara is ea mé. *I am a friend.*
- ✗ Sa bhealach iad. *They are in the way.* Answers: Where are the thorns? **Fault: 'Sa bhealach iad' is not a natural sentence; the verb 'tá' is missing.**
- ✗ Ní féidir liom. *I cannot.* Answers: Can you come out?
- ⌷ Is (An, Ba) · cara (carad, cairde) · mé (tú, sinn)
- ⌷ Cabhróidh (Cabhraíonn, Chabhraigh) · mé · leat (liom, leo)

**Fáilte romhat isteach sa siopa. Céard atá uait inniu, a chara?**

- ✓ Ba mhaith liom builín aráin. *I would like a loaf of bread.*
- ✓ Níl uaim ach cupán tae. *I only want a cup of tea.*
- ✗ Tá mé sa siopa le fada. *I have been in the shop for a long time.* Answers: How long have you been here?
- ✗ Tá an ciseán sin dearg. *That basket is red.* Answers: What color is that basket?
- ⌷ Ba mhaith (Is maith) · liom (leat, linn) · builín · aráin (arán) · le do thoil
- ⌷ An bhfuil (Tá, Níl) · cupán · deas · agat (agam, aige) · ansin

**Bhí sé ag stealladh báistí an tráthnóna ar fad inné. Rinne mé anraith ach bhí sé uafásach mar rinne mé dearmad ar an salann. Cad a dhéanann tusa nuair a bhíonn sé ag cur báistí?**

- ✓ Is maith liom a bheith ag léamh leabhar mar tá sé an-chiúin. *I like to be reading books because it is very quiet.*
- ✓ Bím ag féachaint ar scannáin ar an teilifís nuair atá sé fliuch amuigh. *I do be watching movies on the television when it is wet outside.* **Fault: habitual 'Bím' needs the habitual after 'nuair' too ('a bhíonn'), not 'atá'.**
- ✗ Níl aon bhlas ar an anraith seo mar níl go leor salainn ann. *There is no taste on this soup because there is not enough salt in it.* Answers: What is wrong with the soup?
- ✗ Bhí an aimsir go hiontach inné agus bhí an ghrian ag taitneamh go geal. *The weather was wonderful yesterday and the sun was shining brightly.* Answers: What happened to the weather yesterday?
- ⌷ Léim leabhar maith agus ólaim cupán tae te cois tine. **Cut wrongly.**
- ⌷ Éistim (Éisteann, Éistimid) · le · ceol · agus · déanaim (Déanann, Rinne) · iarracht · anraith · níos fearr · a bhácáil
