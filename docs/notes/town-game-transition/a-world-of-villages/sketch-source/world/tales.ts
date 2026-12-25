import { TALES } from '../tales'
import { hash2 } from '@domain/noise'
import type { Spot } from './model'
/** Throwaway: what people say about a place nobody has written about yet. {way} is where it lies, {Way} the same at the start
 * of a sentence, {tongue} what is spoken there. */
const VILLAGES: [string, string][] = [
  ['The village with the long table', '{Way} there is a village with one long table. Whoever comes last washes up.'],
  ['The village with the rooster', 'In the evening you can see its lights, {way}. In the morning you can hear its rooster, and what they think of it.'],
  ['The village that talks at once', 'They speak {tongue} there, {way}, and all of them at the same time.'],
  ['The village with the bridge', '{Way} somebody is building a bridge. There is no river yet.'],
  ['The village without a clock', '{Way} nobody has been on time since the clock fell into the well.'],
  ['The quiet village', 'My sister lives {way}. She says that it is quiet there. She says it very loudly.'],
  ['The village that smells of bread', 'A smell of bread comes from there, {way}. It cannot be far.'],
  ['The village with the goose', '{Way} they have a goose that watches the gate. Take something for the goose.'],
  ['The village of red doors', '{Way} all of the doors are red. People go home to the wrong house and stay for supper.'],
  ['The village without hats', 'In the village {way} the wind takes all the hats. The next village has a very good hat shop.'],
  ['The steep village', '{Way} there is a village so steep that they tie the soup to the table.'],
  ['The village with two wells', 'They have two wells {way}, one for water and one for gossip.'],
  ['The village of ladders', '{Way} there is a village with more ladders than houses. Something must be very high up.'],
  ['The village that naps', 'Go there in the morning, {way}. In the afternoon even the dogs are asleep.'],
  ['The village with the drum', 'When something happens {way}, they beat the drum. When nothing happens, they beat it as well.'],
  ['The village of kites', 'You see the kites before you see the village, {way}.'],
  ['The village of pears', '{Way} they have so many pears that they pay each other in pears.'],
  ['The village with one corner', 'It has only one street, {way}, and still everybody meets at the corner.'],
  ['The village that waves', '{Way} people wave at everybody. They once waved at a cow for an hour.'],
  ['The village with the echo', '{Way} everything is said twice. It is a very polite echo.'],
  ['The village of one soup', '{Way} they all cook one soup together. The pot has not been empty since my grandmother was small.'],
  ['The village with the tall tree', '{Way} they have a tree so tall that they ask it about the weather.'],
  ['The village of umbrellas', 'They all carry umbrellas {way}, and it never rains. They say that this is why.'],
  ['The village that moved', '{Way} there is a village that was somewhere else last year. They like the view.'],
]
const which = (s: Spot) => VILLAGES[Math.floor(hash2(Math.round(s.place.lat * 100), Math.round(s.place.lon * 100), 5) * VILLAGES.length)]
const FINDS: Record<string, string[]> = {
  bus: ['{Way} a bus has stopped. Everybody got out to push, and then they had lunch.'], cave: ['{Way} there is a cave. I called into it once, and it asked who I was.'], temple: ['{Way} something old sticks out of the trees. It has more steps than one would like.'],
  pools: ['{Way} the water is as blue as paint, and as cold as Monday.'], ceiba: ['There is a tree {way} that is wider than my house. It has more visitors, too.'], cenote: ['{Way} there is a round hole full of sky. Hold on to your hat.'], salt: ['{Way} the ground is white, and it is not snow. I have tasted it.'],
  lighthouse: ['{Way} there is a light at night. It winks at me. I wink back.'], radio: ['There is a tower {way}. When the wind is right, my teapot plays music.'], ash: ['{Way} there is a black hill, and people who have just slid down it.'], volcano: ['There is a mountain {way} that smokes. It has been trying to stop.'],
  canoe: ['{Way} the trail ends at the river, and somebody with a canoe goes on.'], turtle: ['{Way} turtles come out of the sea at night. They are never in a hurry.'], spring: ['{Way} there is warm water in the ground. Somebody went in years ago and has not wanted to come out.'], quetzal: ['{Way} there is a bird that everybody has just missed.'], balls: ['{Way} there are stones as round as the moon. Nobody has ever dropped one twice.'],
}
export function taleOf(s: Spot, way: string, tongues: string[]): string {
  const text = TALES[s.place.id] ?? (s.place.landing ? `${s.place.name} is {way}. It is known for ${s.place.known}.` : s.place.icon ? FINDS[s.place.icon][0] : which(s)[1])
  const where = `${way} of here`; return text.replace('{way}', where).replace('{Way}', where[0].toUpperCase() + where.slice(1)).replace('{tongue}', tongues.join(' and '))
}
const NAMES: Record<string, string> = { bus: 'A bus that has stopped', cave: 'A cave', temple: 'A temple', pools: 'Blue pools', ceiba: 'A very wide tree', cenote: 'A round hole full of water', salt: 'White ground', lighthouse: 'A light by the sea', radio: 'A radio tower', ash: 'A black hill', volcano: 'A mountain that smokes', canoe: 'A landing by the river', turtle: 'A beach with turtles', spring: 'A hot spring', quetzal: 'A tree with a bird in it', balls: 'Round stones' }
/** What a place is called that has no name of its own yet. */
export const nameless = (s: Spot) => s.place.icon ? NAMES[s.place.icon] ?? 'Something' : which(s)[0]
