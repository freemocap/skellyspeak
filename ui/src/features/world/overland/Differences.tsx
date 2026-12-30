import { useMemo } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { LineToSay } from '../../../components/reading/LineToSay'
import { ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { nameIn, taughtBy, type MapLanguage } from '../../../domain/world/languages'
import { languageFor } from '../../../platform/ipc/tauri'
import { SpokenHere } from '../FirstWords'

/** What is worth knowing about a language before its first word, one sentence each. They are put for somebody
 * who comes from a language where it is not so. */
export function sayings(tr: ReturnType<typeof useI18n>): Record<string, string> {
  return {
    'whole-sentence-words': tr('One word can be a whole sentence.'),
    'verb-last': tr('The verb comes last: “The baker bread bakes.”'),
    'verb-first': tr('The verb comes first: “Bakes the baker bread.”'),
    'object-first': tr('What it is about comes first: “Bread the baker bakes.”'),
    'any-order': tr('The words can stand in almost any order.'),
    'verb-says-who': tr('“I”, “you” and “she” are left out: the verb says who.'),
    'pronouns-left-out': tr('“I” and “you” can be left out.'),
    tones: tr('Another tone makes another word.'),
    'describing-after': tr('Adjectives come after the noun: “bread warm”.'),
    'polite-you': tr('Two words for “you”: close and polite'),
    'many-yous': tr('Many words for “you”, from close to very polite'),
    'no-you': tr('A name or a title is the polite “you”.'),
    'no-articles': tr('There is no “the” and no “a”.'),
    'the-is-an-ending': tr('“The” is part of the noun.'),
    'no-the': tr('There is an “a”, but no “the”.'),
    'question-word': tr('A small word makes a sentence a question.'),
    'question-by-voice': tr('Only the voice makes a sentence a question.'),
    'counting-words': tr('Numbers need a counting word: “three sheets of paper”.'),
    'in-comes-after': tr('“In” comes after: “the café in”.'),
    'no-plural': tr('One or many, the noun stays: “two bread”.'),
    'said-twice': tr('Saying the word twice means more than one.'),
    'plural-in-front': tr('The plural changes the beginning of the noun.'),
    'two-wes': tr('Two words for “we”: with you, without you'),
    'not-twice': tr('“Not” stands before and after the verb.'),
    'not-in-the-verb': tr('“Not” is a part of the verb.'),
    twenties: tr('People count in twenties.'),
    'kinds-of-nouns': tr('Nouns come in groups, and other words match them.'),
    'nouns-change': tr('Nouns change form with their role in the sentence.'),
    'do-asks': tr('An extra little word, “do”, opens most questions.'),
    'said-otherwise': tr('Spelling and sound often differ.'),
    'small-word-after': tr('A small word after a verb changes its meaning.'),
  }
}

/** What the examples of `ui/tools/language-examples.yaml` mean. They are the same in every language. */
export function meanings(tr: ReturnType<typeof useI18n>): Record<string, string> {
  return {
    'The baker bakes the bread.': tr('The baker bakes the bread.'), 'The baker bakes bread today.': tr('The baker bakes bread today.'), 'Mother bakes bread.': tr('Mother bakes bread.'),
    'I eat bread.': tr('I eat bread.'), 'You eat bread.': tr('You eat bread.'), 'We eat bread.': tr('We eat bread.'), 'I am not eating.': tr('I am not eating.'),
    mother: tr('mother'), horse: tr('horse'), dog: tr('dog'), ghost: tr('ghost'), rain: tr('rain'), candy: tr('candy'), eighty: tr('eighty'),
    'warm bread': tr('warm bread'), 'good bread': tr('good bread'), 'good soup': tr('good soup'), 'a good book': tr('a good book'), 'three books': tr('three books'), 'two loaves of bread': tr('two loaves of bread'),
    'How are you? (to a friend)': tr('How are you? (to a friend)'), 'How are you? (politely)': tr('How are you? (politely)'), 'Is this your bread?': tr('Is this your bread?'), 'Is this bread?': tr('Is this bread?'),
    'Do you like bread?': tr('Do you like bread?'), 'The bread is warm.': tr('The bread is warm.'), bread: tr('bread'), 'the bread': tr('the bread'), 'the soup': tr('the soup'), 'the chair': tr('the chair'),
    'in the café': tr('in the café'), 'the room': tr('the room'), 'in the room': tr('in the room'), 'a book': tr('a book'), books: tr('books'), 'This is a book.': tr('This is a book.'), 'I am reading a book.': tr('I am reading a book.'),
    'we, and you too': tr('we, and you too'), 'we, but not you': tr('we, but not you'), 'the baker': tr('the baker'), 'the baker’s bread': tr('the baker’s bread'), 'The baker is here.': tr('The baker is here.'), 'I see the baker.': tr('I see the baker.'),
    'I drink water.': tr('I drink water.'), 'You drink water.': tr('You drink water.'), 'Is this water?': tr('Is this water?'), 'I do not know.': tr('I do not know.'),
    house: tr('house'), 'the house': tr('the house'), 'in the house': tr('in the house'), 'big house': tr('big house'), 'two houses': tr('two houses'), houses: tr('houses'),
    'good house': tr('good house'), 'The house is big.': tr('The house is big.'), 'the dog': tr('the dog'), 'big dog': tr('big dog'), 'two dogs': tr('two dogs'),
    dogs: tr('dogs'), 'you (to a friend)': tr('you (to a friend)'), 'you (politely)': tr('you (politely)'), child: tr('child'), children: tr('children'), 'the child': tr('the child'),
    'I see a dog.': tr('I see a dog.'), 'You see a dog.': tr('You see a dog.'), 'good water': tr('good water'), forty: tr('forty'), 'I will have to go to the airport.': tr('I will have to go to the airport.'),
    'I have a terrible headache.': tr('I have a terrible headache.'), 'I eat meat.': tr('I eat meat.'), 'I drink.': tr('I drink.'), 'You drink.': tr('You drink.'),
    soup: tr('soup'), water: tr('water'), whip: tr('whip'), medicine: tr('medicine'), mouth: tr('mouth'), farmers: tr('farmers'), beans: tr('beans'), good: tr('good'),
    father: tr('father'), husband: tr('husband'), vehicle: tr('vehicle'), egg: tr('egg'), cloth: tr('cloth'), man: tr('man'), woman: tr('woman'),
    'My friend is here.': tr('My friend is here.'), 'I see my friend.': tr('I see my friend.'), 'to give': tr('to give'), 'to stop trying': tr('to stop trying'),
  }
}
const MOST = 6
/** What each of them means is what there is to see in it. */
const ALL = { meanings: true, sounds: true }

/** An example is a line like any other: it can be heard and its words open, as far as the app speaks that language. */
function Example({ code, text, romanized, meaning }: { code: string; text: string; romanized: string | null; meaning: string }) {
  const taught = taughtBy(code), language = taught ? languageFor(taught) : undefined
  const line = <LineToSay text={text} about={{ romanized, meaning }} shown={ALL} lang={code} />
  return language ? <SpokenHere language={language.code} variety={language.defaultVariety}>{line}</SpokenHere> : <ReadingScopeContext value={null}>{line}</ReadingScopeContext>
}

/** Only what is not the same in the language somebody comes from, and only what can be shown in the language itself: first
 * the example, then what there is to see in it. */
export function Differences({ one, from }: { one: MapLanguage; from: MapLanguage | undefined }) {
  const tr = useI18n()
  const [says, means] = useMemo(() => [sayings(tr), meanings(tr)], [tr])
  const list = one.code === from?.code ? [] : one.remarkable.filter(name => one.examples[name] && !from?.remarkable.includes(name)).slice(0, MOST)
  if (list.length === 0) return null
  return <section><h3>{from ? tr('What is different from {language}', { language: nameIn(from, tr.locale) }) : tr('What is special about it')}</h3>
    <ul className="atlas-sayings">{list.map(name => <li key={name}>
      {one.examples[name]?.map(([text, romanized, meaning]) => <p key={text}><Example code={one.code} text={text} romanized={romanized} meaning={meaning ? means[meaning] ?? meaning : ''} /></p>)}
      <small>{says[name]}</small>
    </li>)}</ul>
  </section>
}
