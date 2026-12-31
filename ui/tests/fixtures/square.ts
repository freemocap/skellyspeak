import { sequence } from '../../src/domain/world/noise'
import type { HairCut, PickSquarePersonInput, PrepareSquareRoundInput, ReadingInput, SkinTone, Speaker, SquareCallView, SquarePersonView, SquarePickedView, SquareResultView, SquareRoundView, SquareThing, SquareView, WorldPaint } from '../../src/generated/contracts'
import { humOf } from './sounds'
import { worldCatalog, type WorldStandIn } from './world'

/** The square for tests and previews, in memory: crowds that are the same every time, and lines that are true of whoever is meant and of
 * nobody else who stands there. The real ones are written by a model. */

type Both = readonly [woman: string, man: string]
const SKIN: readonly SkinTone[] = ['porcelain', 'fair', 'tan', 'brown', 'deep'], CUTS: readonly HairCut[] = ['long', 'short', 'curly', 'bun', 'braids', 'short', 'bob', 'curly']
const HAIR = ['black', 'teak', 'gold', 'orange', 'grey'] as const satisfies readonly WorldPaint[], SHIRTS = ['red', 'cobalt', 'leaf', 'gold', 'white', 'black', 'violet', 'pink'] as const satisfies readonly WorldPaint[]
const THINGS: readonly SquareThing[] = ['cat', 'dog', 'hen', 'parrot', 'book', 'letter', 'map', 'cup', 'bread', 'cake', 'ice_cream', 'flowers', 'umbrella', 'guitar', 'balloon', 'ball', 'present', 'clock']
interface Speech {
  hair: (color: string) => Both
  colors: readonly string[]
  shirt: (color: string) => Both
  shirts: readonly string[]
  has: (thing: string) => Both
  things: readonly string[]
  glasses: Both
  beard: Both
  /** A wrong color is named first. */
  no: (wrong: string, right: string) => string
  /** The whole line, short and long. */
  short: (parts: readonly string[], woman: boolean) => string
  long: (parts: readonly string[], woman: boolean) => string
}
const alike = (text: string): Both => [text, text]
const listed = (parts: readonly string[], and: string) => parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}` : parts[0]
const SPEECH: Readonly<Record<string, Speech>> = {
  spanish: {
    hair: color => alike(`el pelo ${color}`), colors: ['negro', 'castaño', 'rubio', 'rojo', 'gris'], shirt: color => alike(`una camisa ${color}`), shirts: ['roja', 'azul', 'verde', 'amarilla', 'blanca', 'negra', 'morada', 'rosa'],
    has: thing => alike(thing), things: ['un gato', 'un perro', 'una gallina', 'un loro', 'un libro', 'una carta', 'un mapa', 'una taza', 'pan', 'una tarta', 'un helado', 'flores', 'un paraguas', 'una guitarra', 'un globo', 'una pelota', 'un regalo', 'un reloj'],
    glasses: alike('gafas'), beard: alike('barba'), no: (wrong, right) => `${wrong}, no, perdón, ${right}`,
    short: (parts, woman) => `Busco a mi ${woman ? 'hermana' : 'hermano'}. Tiene ${listed(parts, 'y')}.`,
    long: (parts, woman) => `¿Ha visto a mi ${woman ? 'hermana' : 'hermano'}? Tiene ${listed(parts, 'y')}, y hace un rato que no ${woman ? 'la' : 'lo'} encuentro.`,
  },
  arabic: {
    hair: color => [`شَعْرُهَا ${color}`, `شَعْرُه ${color}`], colors: ['أَسْوَد', 'بُنِّي', 'أَشْقَر', 'أَحْمَر', 'رَمَادِي'], shirt: color => [`لَابْسِة قَمِيص ${color}`, `لَابِس قَمِيص ${color}`], shirts: ['أَحْمَر', 'أَزْرَق', 'أَخْضَر', 'أَصْفَر', 'أَبْيَض', 'أَسْوَد', 'بَنَفْسَجِي', 'زَهْرِي'],
    has: thing => [`مَعْهَا ${thing}`, `مَعُه ${thing}`], things: ['بِسِّة', 'كَلْب', 'دْجَاجِة', 'بَبَّغَاء', 'كْتَاب', 'رِسَالِة', 'خَرِيطَة', 'فِنْجَان', 'خُبْز', 'كَيْك', 'بُوظَة', 'وُرُود', 'شَمْسِيِّة', 'غِيتَار', 'بَالُون', 'طَابِة', 'هْدِيِّة', 'سَاعَة'],
    glasses: ['لَابْسِة نَضَّارَات', 'لَابِس نَضَّارَات'], beard: alike('عِنْدُه لِحْيِة'), no: (wrong, right) => `${wrong}، لَا، عَفْوًا، ${right}`,
    short: (parts, woman) => `عَمْ دَوِّر عَلَى ${woman ? 'أُخْتِي' : 'أَخِي'}. ${parts.join(' وْ')}.`,
    long: (parts, woman) => `عَفْوًا، شِفْت ${woman ? 'أُخْتِي' : 'أَخِي'}؟ ${parts.join(' وْ')}، وْصَارْ لِي شْوَيّ عَمْ دَوِّر ${woman ? 'عَلَيْهَا' : 'عَلَيْه'} وْمَا ${woman ? 'لَقَيْتْهَا' : 'لَقَيْتُه'}.`,
  },
}
/** What all of that means. */
const ENGLISH: Speech = {
  hair: color => alike(`${color} hair`), colors: ['black', 'brown', 'blond', 'red', 'gray'], shirt: color => alike(`a ${color} shirt`), shirts: ['red', 'blue', 'green', 'yellow', 'white', 'black', 'purple', 'pink'],
  has: thing => alike(thing), things: ['a cat', 'a dog', 'a hen', 'a parrot', 'a book', 'a letter', 'a map', 'a cup', 'bread', 'a cake', 'an ice cream', 'flowers', 'an umbrella', 'a guitar', 'a balloon', 'a ball', 'a present', 'a clock'],
  glasses: alike('glasses'), beard: alike('a beard'), no: (wrong, right) => `${wrong}, no, sorry, ${right}`,
  short: (parts, woman) => `I’m looking for my ${woman ? 'sister' : 'brother'}. ${woman ? 'She' : 'He'} has ${listed(parts, 'and')}.`,
  long: (parts, woman) => `Have you seen my ${woman ? 'sister' : 'brother'}? ${woman ? 'She' : 'He'} has ${listed(parts, 'and')}, and I can’t find ${woman ? 'her' : 'him'}.`,
}
const LADIES: readonly HairCut[] = ['long', 'bun', 'braids', 'bob']
const isWoman = ({ look: { skirt } }: SquarePersonView) => skirt

function somebody(random: () => number): SquarePersonView {
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)], worn = pick(CUTS), man = !LADIES.includes(worn), beard = man && random() < 0.4, mustache = man && !beard && random() < 0.3
  // More than short hair has only a man with a beard, so that everybody sees that he is one.
  const cut = man && !beard ? 'short' : worn
  const headwear = random() < 0.24 ? pick(['straw', 'cap', 'scarf'] as const) : 'none', covered = headwear === 'scarf'
  return {
    look: { skin: pick(SKIN), hair: pick(HAIR), cut, headwear: covered && man ? 'cap' : headwear, top: pick(SHIRTS), bottom: pick(['teal', 'indigo', 'rose'] as const), skirt: !man, apron: null, beard, glasses: random() < 0.3 },
    mustache, earrings: !man && random() < 0.4, tie: man && random() < 0.25, flower: !man && headwear === 'none' && random() < 0.2, holds: random() < 0.6 ? pick(THINGS) : null, seed: Math.floor(random() * 1000),
  }
}

/** Something that is so with somebody, what is said of it, and what that means. */
interface Fact { id: string; say: Both; means: Both }
function factsOf({ look, holds }: SquarePersonView, speech: Speech, changes: boolean): Fact[] {
  const color = HAIR.indexOf(look.hair as typeof HAIR[number]), cloth = SHIRTS.indexOf(look.top as typeof SHIRTS[number]), other = (cloth + 3) % SHIRTS.length, facts: Fact[] = []
  const add = (id: string, tell: (speech: Speech) => Both) => { facts.push({ id, say: tell(speech), means: tell(ENGLISH) }) }
  if (holds) add(holds, ({ has, things }) => has(things[THINGS.indexOf(holds)]))
  add(`shirt ${look.top}`, ({ shirt, shirts, no }) => shirt(changes ? no(shirts[other], shirts[cloth]) : shirts[cloth]))
  if (look.headwear !== 'scarf') add(`hair ${look.hair}`, ({ hair, colors }) => hair(colors[color]))
  if (look.glasses) add('glasses', ({ glasses }) => glasses)
  if (look.beard) add('beard', ({ beard }) => beard)
  return facts
}

export interface SquareStandIn {
  answer: (command: string, args: unknown) => unknown
  /** Every round that was asked for, and everybody who was pressed. */
  readonly prepared: readonly PrepareSquareRoundInput[]
  readonly picked: readonly PickSquarePersonInput[]
  /** Who is meant by whoever is looking for somebody now, for whoever plays a round by itself. */
  meant: () => number | null
}

/** `follows` is how hard it is by itself, `rounds` how many there were before, and `takes` for how many milliseconds a round is written. */
export function createSquareStandIn(world: WorldStandIn, { follows = 25, rounds: before = 0, takes = 0 }: { follows?: number; rounds?: number; takes?: number } = {}): SquareStandIn {
  const policy = worldCatalog.behavioralShaping.square
  const prepared: PrepareSquareRoundInput[] = [], picked: PickSquarePersonInput[] = [], asked = new Map<string, ReadingInput>(), meanings = new Map<string, string>(), waiting = new Map<string, { view: SquareRoundView; villageId: string }>()
  let [rounds, best, reading, now]: [number, number | null, number, string | null] = [before, before > 0 ? 17 : null, 0, null]
  let picks: PickSquarePersonInput[] = [], done: SquareResultView | null = null
  const stepOf = (challenge: number) => policy.steps.filter(({ from }) => from <= challenge).at(-1)!
  const villageOf = (id: string) => world.snapshot.villages.find(village => village.id === id)!
  const view = (villageId: string): SquareView => ({ languageId: villageOf(villageId).languageId, follows, rounds, best })

  function write({ villageId, challenge: chosen }: PrepareSquareRoundInput): SquareRoundView {
    const { languageId, varietyId } = villageOf(villageId), challenge = chosen ?? follows, random = sequence(prepared.length * 101 + 7), speech = SPEECH[languageId] ?? SPEECH.spanish
    const step = stepOf(challenge), long = step.way === 'at_ease' || step.way === 'quick'
    const people = Array.from({ length: step.people + policy.calls - 1 }, () => somebody(random)), speakers = world.snapshot.villages.filter(village => village.languageId === languageId).flatMap(({ npcs, name }) => npcs.filter(npc => !npc.guest).map(npc => ({ npc, town: name })))
    const first = Array.from({ length: step.people }, (_, nth) => nth)
    let there = first
    const calls = Array.from({ length: policy.calls }, (_, nth): SquareCallView => {
      const changes = step.changes > 0 && nth % 2 === 1, all = there.map(person => ({ person, facts: factsOf(people[person], speech, changes) }))
      /** As few things as tell somebody apart from everybody else who is there, but as many as there are to be. */
      const tells = ({ person, facts }: typeof all[number]) => {
        const told: Fact[] = [], fits = () => all.filter(other => told.every(({ id }) => other.facts.some(fact => fact.id === id)))
        for (const fact of facts) if (told.length < step.things || fits().length > 1) told.push(fact)
        return fits().length === 1 ? { person, told } : null
      }
      const { person, told }: { person: number; told: Fact[] } = Array.from(all, (_, off) => all[(nth * 5 + 2 + off) % all.length]).map(tells).find(one => one !== null)!
      const comes = nth < policy.calls - 1 ? step.people + nth : null, woman = isWoman(people[person]), { npc, town } = speakers[(nth * 3 + 1) % speakers.length]
      const who: Speaker = { npcId: npc.id, name: npc.displayName, romanizedName: npc.romanizedName, look: npc.look, town, voice: 'coral' }
      there = there.flatMap(one => one !== person ? [one] : comes === null ? [] : [comes])
      const lineIn = (whose: Speech, of: 'say' | 'means') => whose[long ? 'long' : 'short'](told.map(fact => fact[of][woman ? 0 : 1]), woman), text = lineIn(speech, 'say')
      meanings.set(text, lineIn(ENGLISH, 'means'))
      return { nth, who, text, person, comes }
    })
    const own: SquareRoundView = { id: `square-round-${prepared.length}`, languageId, varietyId, challenge, people, there: first, calls }
    waiting.set(own.id, { view: own, villageId })
    return own
  }
  const refuse = (message: string): never => { throw { code: 'conflict', message, retryable: false } }
  const isRight = ({ nth, person }: PickSquarePersonInput) => waiting.get(now!)!.view.calls[nth].person === person
  /** Being early only counts for whoever has not read it. */
  const byEar = ({ nth, early, read }: PickSquarePersonInput) => early && !read && !picks.some(other => other.nth === nth && other.read)
  const paysFor = (pick: PickSquarePersonInput) => !isRight(pick) ? 0 : picks.some(other => other.nth === pick.nth && !isRight(other)) ? policy.coins.later : stepOf(waiting.get(now!)!.view.challenge).at_once + (byEar(pick) ? policy.coins.early : 0)
  const press = (input: PickSquarePersonInput): SquarePickedView => {
    if (input.roundId !== now || done) refuse('That round is over.')
    picked.push(input); picks.push(input)
    return { right: isRight(input), coins: paysFor(input) }
  }
  const finish = (): SquareResultView => {
    if (done) return done
    const { view: { calls }, villageId } = waiting.get(now!)!, found = picks.filter(isRight), atOnce = found.filter(({ nth }) => picks.filter(pick => pick.nth === nth).length === 1)
    // What finding all of them at once brings is part of what a round is worth. What a record brings is not.
    const paid = picks.reduce((sum, pick) => sum + paysFor(pick), 0), whole = atOnce.length === calls.length ? policy.coins.all_at_once : 0, worth = paid + whole, record = best !== null && worth > best, bonus = whole + (record ? policy.coins.record : 0)
    if (paid > 0) { rounds += 1; best = Math.max(best ?? 0, worth); world.earn(villageId, paid + bonus, 'squareRound') }
    done = { snapshot: world.snapshot, square: view(villageId), calls: calls.length, found: found.length, atOnce: atOnce.length, early: atOnce.filter(byEar).length, coins: paid + bonus, bonus, record }
    return done
  }
  return {
    prepared, picked,
    meant: () => (now === null || done ? null : waiting.get(now)!.view.calls.find(({ nth }) => !picks.some(pick => pick.nth === nth && isRight(pick)))?.person) ?? null,
    answer(command, args) {
      const { villageId, input, roundId } = (args ?? {}) as { villageId: string; input: never; roundId: string }
      switch (command) {
        case 'get_square': return view(villageId)
        case 'prepare_square_round': { const own = write(input); prepared.push(input); return takes > 0 ? new Promise(ready => setTimeout(() => ready(own), takes)) : own }
        case 'begin_square_round': if (!waiting.has(roundId)) refuse('There is no such round.'); [now, picks, done] = [roundId, [], null]; return null
        case 'pick_square_person': return press(input)
        case 'finish_square_round': return finish()
        // What is said aloud, and what a line of a round means. Everything else is asked of whoever stands in for that.
        case 'begin_reading': { const wish = input as ReadingInput; if (wish.aid !== 'speech' && !(wish.aid === 'translation' && meanings.has(wish.text))) return undefined; const id = `square-voice-${++reading}`; asked.set(id, wish); return id }
        case 'run_reading': {
          const wish = asked.get((args as { id: string }).id)
          if (!wish) return undefined
          if (wish.aid === 'translation') return { gloss: null, audioBase64: null, audioAlignment: null, translation: meanings.get(wish.text)!, explanations: null, receipt: null }
          const { audioBase64, alignment } = humOf(wish.text)
          return { gloss: null, audioBase64, audioAlignment: alignment, translation: null, explanations: null, receipt: null }
        }
        default: return undefined
      }
    },
  }
}
