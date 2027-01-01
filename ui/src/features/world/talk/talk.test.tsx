// @vitest-environment jsdom
import { Fragment } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWordCards, wordCard } from '../../../../tests/fixtures/word-cards'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { askingPrice } from '../../../domain/world/economy'
import { asking, offering, phrasesFor } from '../../../domain/world/phrasebook'
import { QUIET, type TalkMoment } from '../../../domain/world/talk'
import type { TakeLine } from '../../../domain/conversation/answer-ways'
import type { DeedKind } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useLineHelpStore } from '../../../state/settings/line-help'
import { useWorldStore, type Coming } from '../../../state/world/world'
import { Leaving, PARTING_MS } from './Leaving'
import { rangeOf } from './SaidWords'
import { TalkHead } from './TalkHead'
import { TalkIdeas, TalkLines } from './TalkLines'
import { TalkNews } from './TalkNews'
import { TalkScene } from './TalkScene'
import { TalkStage } from './TalkStage'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const [KEEPER, GUIDE, DIEGO] = ['village-1:shopkeeper', 'village-1:guide', 'village-1:barista']
const { behavioralShaping: policy, phrasebook, templates } = worldCatalog
const [LOAF] = templates.shop_items
const phrases = phrasesFor(phrasebook, 'spanish', 'spanish-mexico')!
const nameOf = (villager: string) => worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!.residents.find(person => person.villager === villager)!.name
const price = askingPrice(policy, LOAF.base_cost)

/** Where the chat puts them, for as long as somebody has unfolded the ideas. */
const Written = () => useLineHelpStore(state => state.ideas) && <p>Whole answers</p>

let stand: WorldStandIn
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

/** Everything that a conversation held in the village puts into its window, around what is said in it. With `written` the
 * AI writes whole answers to it, which come from the chat. */
async function talk(npcId: string, { inside = false, errand = null, difficulty = null, whole = false, ideas = true, written = false, opens = false, bag = [], before = () => {}, ...options }: StandInOptions & Coming & { whole?: boolean; ideas?: boolean; written?: boolean; /** The words on the screen open. */ opens?: boolean; bag?: readonly string[]; before?: () => void } = {}) {
  useLineHelpStore.getState().show({ ideas })
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], ...options })
  for (const item of bag) stand.carry(item)
  before()
  answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
  await act(async () => { await useWorldStore.getState().talkTo('village-1', npcId, { inside, errand, difficulty }) })
  const [onWrite, onLeave, onExpand] = [vi.fn<TakeLine>(), vi.fn(), vi.fn()], { Around } = opens ? createWordCards() : { Around: Fragment }
  const both = (replies: number, moment: TalkMoment) => <I18nProvider locale="english"><Around><TalkStage replies={replies} said={moment.mine?.turn ?? null}>
    <TalkHead replies={replies} moment={moment} tools={null} whole={whole} expanded={false} onExpand={onExpand} onLeave={onLeave} />
    <TalkScene whole={whole} />
    <TalkNews />
    <TalkIdeas moment={moment} written={written} help={<button type="button">Meanings</button>} />
    <TalkLines moment={moment} written={written && <Written />} onWrite={onWrite} />
    <Leaving doing={moment.doing} onLeave={onLeave} />
  </TalkStage></Around></I18nProvider>
  const view = render(both(0, QUIET))
  let replies = 0
  const mine = (turn: number) => turn > 0 ? { turn, text: 'Sí' } : null
  /** They answer, and the chat, which is not here, reads the village again. */
  const reply = async (during = () => {}) => {
    stand.understand(npcId); during(); replies += 1
    view.rerender(both(replies, { ...QUIET, mine: mine(replies) }))
    await act(() => useWorldStore.getState().refresh())
    expect(useWorldStore.getState().snapshot).toEqual(stand.snapshot)
  }
  return {
    onWrite, onLeave, reply,
    hears: (text: string, doing: TalkMoment['doing'] = null) => view.rerender(both(replies, { mine: mine(replies), theirs: { turn: replies, text }, doing, way: 'said' })),
    /** The learner has said something, and waits for the answer. */
    says: () => view.rerender(both(replies, { ...QUIET, mine: mine(replies + 1) })),
    /** They have said something that does something, and it was answered. */
    does: (kind: DeedKind, item: string, words: string) => reply(() => stand.does(npcId, kind, item, words)),
  }
}
const lines = () => screen.queryByRole('list', { name: 'You could say' })
/** What the talk is about: its first line, over everything that is said. */
const scene = () => document.querySelector('.talk-scene')!
/** Each thing that the last message has brought about. */
const news = () => [...document.querySelectorAll('.talk-news')].map(line => line.textContent)
/** And without the brambles, which every understood message moves. */
const deeds = () => [...document.querySelectorAll('.talk-news:not(.talk-charge)')].map(line => line.textContent)
const offered = () => [...lines()!.children].map(line => line.textContent)
/** Takes one of the lines for the next message. */
const take = (nth: number) => fireEvent.click(within(lines()!).getAllByRole('button', { name: /^Say: / })[nth])
/** What goes along with it, to be shown under it. */
const about = (meaning: string) => expect.objectContaining({ meaning })
const pictured = () => [...lines()!.querySelectorAll('[data-pictured]')].map(line => line.textContent)
const hostOf = (npcId: string) => stand.snapshot.villages[0].npcs.find(npc => npc.id === npcId)!
/** What these phrases look like: the word, what it means, and what comes with it. */
const labels = (ids: readonly string[], more = '') => ids.map(id => phrases.phrase(id)!).map(({ text, meaning }) => text + meaning + more)
const { coins_per_goodbye: BYE, coins_per_gift: GIFT } = policy.economy_rewards
/** What there is to say once nothing more has to be said. */
const goodbyes = labels(phrasebook.suggestions.leaving, `+${BYE}`)
const LOST = labels(['dont-understand'])
/** The button that opens the first words. */
const BOOK = ''

/** The goodbye, over the answer. */
const leaving = () => document.querySelector('.talk-leaving[role=status]')

describe('a conversation in the village', () => {
  it('says who it is with and how hard it is in one row, and what it is about over everything that is said', async () => {
    const { reply } = await talk(GUIDE, { tiers: { cafe: 1, workshop: 1, garden: 1 } })
    const top = screen.getByRole('banner')
    expect(top).toHaveClass('one-row')
    for (const nth of [0, 1]) {
      if (nth) await reply()
      expect(top.querySelector('.talk-name')).toHaveTextContent(new RegExp(`^${nameOf('guide')}$`))
      expect(top.querySelector('.talk-tools')).toHaveTextContent('Absolute zero')
      expect(top).not.toHaveTextContent('skeleton')
      expect(scene()).toHaveTextContent(new RegExp(`^${nameOf('guide')} has never met a skeleton\\.$`))
    }
  })

  it('shows what a traveler out in the wild is about without crashing', async () => {
    stand = createWorldStandIn({ villages: ['oaxaca-valley'] })
    const wildSnapshot = () => {
      const snap = structuredClone(stand.snapshot)
      const npc = snap.villages[0].npcs.find(entry => entry.id === KEEPER)!
      npc.displayName = 'Paco'
      npc.romanizedName = null
      npc.talk = { ...npc.talk, scene: '{name} is swaying in a brightly striped hammock.' }
      return snap
    }
    answerNative((command, args) => {
      if (command === 'get_snapshot') return { languages: bundledLanguages }
      const result = stand.answer(command, args)
      if (command === 'get_world_snapshot') return wildSnapshot()
      if (command === 'open_npc_conversation' && result && typeof result === 'object') {
        return { ...(result as Record<string, unknown>), snapshot: wildSnapshot() }
      }
      return result
    })
    await loadLanguages()
    await useWorldStore.getState().load()
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER, { inside: false, errand: null, difficulty: null }) })
    render(<I18nProvider locale="english"><TalkStage replies={0} said={null}><TalkHead replies={0} moment={QUIET} tools={null} whole={false} expanded={false} onExpand={vi.fn()} onLeave={vi.fn()} /><TalkScene whole={false} /></TalkStage></I18nProvider>)
    expect(screen.getByRole('banner')).toHaveTextContent('Paco')
    expect(scene()).toHaveTextContent('Paco is swaying in a brightly striped hammock.')
  })

  it('shows on a phone what they are talking about, because the room is out of sight there', async () => {
    const box = () => screen.queryByRole('img', { name: 'la caja · The box' })
    // The box comes once they have been talked with behind the counter.
    const before = () => {
      stand.answer('open_npc_conversation', { villageId: 'village-1', npcId: KEEPER, inside: true })
      for (let said = 0; said < policy.visits.replies; said += 1) stand.understand(KEEPER)
    }
    await talk(KEEPER, { inside: true, before })
    expect(scene()).toHaveTextContent('A box has come')
    expect(box()).not.toBeInTheDocument()
    cleanup()
    const { reply } = await talk(KEEPER, { inside: true, before, whole: true })
    // It stays until the last word, whatever is next with them.
    for (let said = 0; said <= policy.visits.replies; said += 1) { expect(box()).toBeInTheDocument(); await reply() }
  })

  it('goes on after their story, and has the words for a goodbye among the others then', async () => {
    const { reply, onLeave, onWrite, hears } = await talk(GUIDE)
    for (let said = 1; said <= policy.visits.guide_replies; said += 1) {
      hears('¿Y qué más?')
      expect(offered()).not.toEqual(expect.arrayContaining(goodbyes))
      await reply()
    }
    // Nobody but the learner says that it is over. Until then there is something to answer.
    hears('¿Te gusta la plaza?')
    const answers = labels(hostOf(GUIDE).talk.onward)
    expect(offered()).toEqual([...answers, ...LOST, ...goodbyes, BOOK])
    take(answers.length + LOST.length)
    expect(onWrite).toHaveBeenCalledExactlyOnceWith('Adiós', true, about('Goodbye'))
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('can be left at any time, and stays whole while its window folds away', async () => {
    const { onLeave, hears } = await talk(GUIDE)
    hears('La plaza está llena de gente hoy.')
    fireEvent.click(screen.getByRole('button', { name: 'Back to Oaxaca Valley' }))
    expect(onLeave).toHaveBeenCalledOnce()
    act(() => useWorldStore.getState().endVisit())
    expect(screen.getByRole('banner')).toHaveTextContent(nameOf('guide'))
    expect(lines()).toBeInTheDocument()
  })

  it('has the first words behind a button, and puts them away once one is picked', async () => {
    const { onWrite, hears } = await talk(GUIDE)
    hears('¿Hablas español?')
    const open = () => { fireEvent.click(screen.getByRole('button', { name: 'First words' })); return screen.getByRole('dialog', { name: 'First words' }) }
    const words = open()
    fireEvent.click(within(words).getByRole('button', { name: 'Say: Mucho gusto' }))
    expect(onWrite).toHaveBeenLastCalledWith('Mucho gusto', true, about('Nice to meet you'))
    expect(words).not.toBeInTheDocument()
    // A line with a word missing at its end leaves the learner to finish it.
    fireEvent.click(within(open()).getByRole('button', { name: /^Say: Me llamo/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Me llamo …', false, about('My name is …'))
  })
})

describe('what the learner could say', () => {
  it('waits behind its key until somebody asks for it, and is put away again with the same key', async () => {
    const key = () => screen.queryByRole('button', { name: 'Ideas' }), help = () => screen.queryByRole('button', { name: 'Meanings' })
    const { hears } = await talk(GUIDE, { ideas: false })
    // There is nothing to unfold until somebody has said something.
    expect(key()).toBeNull()
    hears('¡Ay, un esqueleto! ¿Hablas español?')
    expect(key()).toHaveAttribute('aria-expanded', 'false')
    expect([lines(), help()]).toEqual([null, null])
    fireEvent.click(key()!)
    expect(offered()).toEqual([...labels(['yes', 'a-little', 'no']), ...LOST, BOOK])
    // What stands with each line can be switched as long as there are lines.
    expect(help()).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('skellyspeak:line-help')!)).toMatchObject({ ideas: true })
    fireEvent.click(key()!)
    expect([lines(), help()]).toEqual([null, null])
  })

  it('is there without asking when it is what they came for, and only then', async () => {
    const shop = await talk(KEEPER, { inside: true, errand: { kind: 'ask', item: LOAF.id }, coins: 200, ideas: false })
    shop.hears('¡Hola! ¿Qué busca?')
    expect(offered()).toEqual([expect.stringContaining(`Ask for it: ${LOAF.label}`)])
    cleanup()
    const { hears, reply } = await talk(GUIDE, { ideas: false })
    for (let said = 1; said <= policy.visits.guide_replies; said += 1) { hears('¿Y qué más?'); expect(lines()).toBeNull(); await reply() }
    expect(lines()).toBeNull()
  })

  it('answers what was just asked, whoever wrote it, and goes along with the talk', async () => {
    const { hears, reply, onWrite } = await talk(GUIDE)
    const answers = () => hostOf(GUIDE).talk.answers
    // Until somebody has said something there is nothing to answer, and the row belongs to what the AI is at.
    expect(lines()).toBeNull()
    hears('¡Ay, un esqueleto! ¿Hablas español?')
    expect(offered()).toEqual([...labels(['yes', 'a-little', 'no']), ...LOST, BOOK])
    take(0)
    expect(onWrite).toHaveBeenCalledExactlyOnceWith('Sí', true, about('Yes'))
    await reply()
    hears('Me llamo Itzel. ¿Y tú?')
    expect(answers()).toContain('my-name')
    expect(offered()).toEqual([...labels(answers()), ...LOST, BOOK])
  })

  it('begins with whole answers where the AI writes them, and with the way out of what nobody can follow right after', async () => {
    const { hears, does } = await talk(GUIDE, { written: true })
    hears('¡Ay, un esqueleto! ¿Hablas español?')
    const answers = screen.getByText('Whole answers')
    expect(answers.compareDocumentPosition(lines()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // The short ones are still there, for whoever wants no more than a word.
    expect(offered()).toEqual([...LOST, ...labels(['yes', 'a-little', 'no']), BOOK])
    await does('goodbye', '', 'Adiós')
    hears('¡Adiós!')
    expect([screen.queryByText('Whole answers'), screen.queryByRole('button', { name: 'Ideas' })]).toEqual([null, null])
  })

  it('has a picture where there is something to choose', async () => {
    const { hears } = await talk(KEEPER)
    hears('Necesito un toldo nuevo. ¿Rojo, azul o verde?')
    expect(pictured()).toEqual(labels(['red', 'blue', 'green']))
    expect(lines()!.querySelectorAll('[data-pictured] canvas')).toHaveLength(3)
  })

  it('shows what was decided until the learner says something else, whenever it is known', async () => {
    const { says, reply } = await talk(KEEPER)
    await reply()
    expect(news()).not.toContain('New in the village')
    // The village can know of it before the answer is on the screen.
    says()
    stand.decide(KEEPER, 'blue')
    await act(async () => { await useWorldStore.getState().refresh() })
    expect(news()).toContain('New in the village')
    await reply()
    expect(news()).toContain('New in the village')
    says()
    expect(news()).not.toContain('New in the village')
    await reply()
    expect(news()).not.toContain('New in the village')
  })

  it('is their own business from the middle levels on', async () => {
    const { hears } = await talk(GUIDE, { difficulty: 'intermediate' })
    hears('La plaza está llena de gente hoy.')
    expect(lines()).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ideas' })).toBeNull()
  })

  it('can be written for them at those levels as well, for whoever asks', async () => {
    const { hears } = await talk(GUIDE, { difficulty: 'intermediate', written: true, ideas: false })
    hears('La plaza está llena de gente hoy.')
    expect(screen.queryByText('Whole answers')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ideas' }))
    expect(screen.getByText('Whole answers')).toBeInTheDocument()
    expect(lines()).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Meanings' })).toBeInTheDocument()
  })
})

describe('over the thorns', () => {
  const { thorns } = templates.location_archetypes.find(place => place.id === 'cafe')!
  const marks = (name: string) => screen.getByRole('banner').querySelectorAll(`[data-mark=${name}]`).length

  it('one lets go with every reply they understand, for as long as it takes', async () => {
    const { reply, onWrite, hears } = await talk(DIEGO)
    expect(scene()).toHaveTextContent(`${nameOf('barista')} is stuck in front of the café.`)
    for (let gone = 0; gone < thorns; gone += 1) {
      expect([marks('bloom'), marks('thorn')]).toEqual([gone, thorns - gone])
      expect(screen.getByRole('button', { name: `Brambles: ${gone} of ${thorns} patches gone` })).toBeInTheDocument()
      hears('¿Quién es?')
      expect(offered()).not.toEqual(expect.arrayContaining(goodbyes))
      await reply()
    }
    // Then they are free: the hedge stays fully bloomed in the header with a ready-to-clear status.
    expect([marks('bloom'), marks('thorn')]).toEqual([thorns, 0])
    expect(scene()).toHaveTextContent(`${nameOf('barista')} is stuck in front of the café.`)
    expect(news()).toEqual([`${templates.location_archetypes.find(place => place.id === 'cafe')!.tiers[0].name} is ready to open.`, `The brambles let go of ${nameOf('barista')}.`])
    // Something to say to that, which lets them say what it is like.
    const relief = screen.getByRole('button', { name: 'Say: ¡Felicidades!' })
    fireEvent.click(relief)
    expect(onWrite).toHaveBeenCalledExactlyOnceWith('¡Felicidades!', true, about('Congratulations'))
    expect(offered()).toEqual(expect.arrayContaining(goodbyes))
    await reply()
    expect(relief).not.toBeInTheDocument()
    expect(offered().slice(-goodbyes.length - 1)).toEqual([...goodbyes, BOOK])
  })

  it('shows and charges bramble progress across buildings when guide replies spill over', async () => {
    const { reply } = await talk(GUIDE, { asleep: true })
    const plaza = templates.location_archetypes.find(place => place.id === 'plaza')!
    const shop = templates.location_archetypes.find(place => place.id === 'shop')!
    expect([marks('bloom'), marks('thorn')]).toEqual([0, plaza.thorns])
    await reply()
    expect([marks('bloom'), marks('thorn')]).toEqual([1, plaza.thorns - 1])
    expect(news()).toEqual([`${plaza.tiers[0].name}: 1 of ${plaza.thorns} brambles gone`])
    // Second reply spills over to the next closed building once the square reaches `left_for_their_own_talk`.
    await reply()
    expect(news()).toEqual([`${shop.tiers[0].name}: 1 of ${shop.thorns} brambles gone`])
  })

  it('is no matter once every place in the village is open', async () => {
    await talk(GUIDE, { tiers: { cafe: 1, workshop: 1, garden: 1 } })
    expect(marks('thorn') + marks('bloom')).toBe(0)
  })
})

describe('in the shop', () => {
  const loaf = phrases.goods[LOAF.id]
  const { text } = asking(phrasebook, 'spanish', 'spanish-mexico', LOAF.id)!

  it('everything on the shelf can be asked for, with what the learner came for in front', async () => {
    const { hears, onWrite } = await talk(KEEPER, { inside: true, errand: { kind: 'ask', item: LOAF.id }, coins: 200 })
    hears('¡Hola! ¿Qué busca?')
    const shelf = templates.shop_items.filter(item => item.required_shop_tier === 1)
    const sentences = [LOAF, ...shelf.filter(item => item !== LOAF)].map(item => asking(phrasebook, 'spanish', 'spanish-mexico', item.id)!.text)
    // What answers the question itself comes after that, and can have a picture as well.
    expect(pictured().slice(0, sentences.length).map(line => sentences.findIndex(sentence => line!.startsWith(sentence)))).toEqual(sentences.map((_, nth) => nth))
    // What it costs for whoever asks is on it.
    expect(pictured()[1]).toMatch(new RegExp(`${askingPrice(policy, shelf.find(item => item !== LOAF)!.base_cost)}$`))
    take(0)
    expect(onWrite).toHaveBeenCalledExactlyOnceWith(text, true, about(`Ask for it: ${LOAF.label}`))
  })

  it('whoever has heard the price takes it or leaves it, and has it once they have said so', async () => {
    const { does, hears, onWrite } = await talk(KEEPER, { inside: true, errand: { kind: 'ask', item: LOAF.id }, coins: 200 })
    hears('¡Hola! ¿Qué busca?')
    await does('request', LOAF.id, loaf.text)
    hears(`El pan cuesta ${price} monedas. ¿Lo quiere?`)
    expect(offered()).toEqual([...labels(phrasebook.suggestions.buying), ...LOST, BOOK])
    // Nothing has changed hands yet.
    expect(news().filter(line => line!.includes('bag'))).toEqual([])
    take(1)
    expect(onWrite).toHaveBeenLastCalledWith('Me lo llevo', true, about('I’ll take it'))
    await does('purchase', LOAF.id, 'Me lo llevo')
    expect(news()).toContain(`In your bag: ${LOAF.label}-${price}`)
    // What they came for is done.
    hears('Aquí tiene.')
    expect(offered().filter(line => line!.startsWith(text))).toHaveLength(1)
  })
})

describe('in the café', () => {
  const [coffee] = templates.menu
  const menu = templates.menu.filter(({ phrase }) => ['coffee', 'tea', 'chocolate'].includes(phrase))

  it('what is asked for is put down in front of them, for coins or without', async () => {
    const { does, hears } = await talk(DIEGO, { inside: true, tiers: { cafe: 1 }, coins: coffee.price })
    expect(scene()).toHaveTextContent('is waiting for your order.')
    hears('¡Hola! ¿Café, té o chocolate?')
    expect(pictured()).toEqual(menu.map(({ phrase, price }) => labels([phrase])[0] + price))
    await does('order', coffee.phrase, 'Un café')
    expect(deeds()).toEqual([`In front of you: Coffee-${coffee.price}`])
    // A visit pays, so that there is something to spend again.
    act(() => useWorldStore.getState().endVisit())
    cleanup()
    const poor = await talk(DIEGO, { inside: true, tiers: { cafe: 1 }, coins: -policy.economy_rewards.coins_per_message.typed })
    await poor.does('order', coffee.phrase, 'Un café')
    expect(deeds()).toEqual(['In front of you: CoffeeOn the house'])
  })
})

describe('something from the bag', () => {
  const { text } = offering(phrasebook, 'spanish', 'spanish-mexico', LOAF.id)!

  it('is given by saying so, and the sentence for it is at hand', async () => {
    const { hears, does, onWrite } = await talk(GUIDE, { bag: [LOAF.id, LOAF.id] })
    hears('¡Ay, un esqueleto! ¿Hablas español?')
    fireEvent.click(screen.getByRole('button', { name: 'Offer something from your bag' }))
    const bag = screen.getByRole('dialog', { name: 'In your bag' })
    // Two of a kind are one line.
    const [offer, ...others] = within(bag).getAllByRole('button', { name: /^Say: / })
    expect(others).toEqual([])
    fireEvent.click(offer)
    expect(onWrite).toHaveBeenCalledExactlyOnceWith(text, true, about(LOAF.label))
    expect(bag).not.toBeInTheDocument()
    await does('gift', LOAF.id, 'un pan')
    expect(news()).toContain(`You gave away: ${LOAF.label}+${GIFT}`)
  })

  it('leads the lines when it is what they came for, until it has been handed over', async () => {
    const { hears, reply, does } = await talk(GUIDE, { bag: [LOAF.id], errand: { kind: 'give', item: LOAF.id }, difficulty: 'intermediate' })
    hears('¡Hola!')
    expect(offered()[0]).toBe(`${text}Offer it: ${LOAF.label}`)
    await reply()
    hears('¿Qué tal?')
    expect(offered()[0]).toBe(`${text}Offer it: ${LOAF.label}`)
    await does('gift', LOAF.id, 'un pan')
    hears('¡Gracias!')
    expect(lines()).not.toBeInTheDocument()
  })

  it('stays there as long as thorns are in between', async () => {
    const { hears } = await talk(DIEGO, { bag: [LOAF.id] })
    hears('¡Hola! ¿Hay alguien?')
    expect(screen.queryByRole('button', { name: 'Offer something from your bag' })).not.toBeInTheDocument()
  })
})

describe('what is news', () => {
  it('is the last thing that came true, whatever it was', async () => {
    const { does, reply } = await talk(KEEPER, { bag: [LOAF.id] })
    await does('gift', LOAF.id, 'un pan')
    expect(news().at(-1)).toContain('You gave away')
    await reply(() => stand.decide(KEEPER, 'blue'))
    expect(news().at(-1)).toBe('New in the village')
    expect(news().join()).not.toContain('You gave away')
    // It is read aloud as soon as it is there.
    expect(document.querySelector('.talk-done')).toHaveAttribute('role', 'status')
  })

  it('is everything that one message has brought about, in its order', async () => {
    const { reply } = await talk(DIEGO, { inside: true, tiers: { cafe: 1 }, bag: [LOAF.id] })
    await reply(() => { stand.does(DIEGO, 'order', 'coffee', 'un café'); stand.does(DIEGO, 'order', 'bread', 'y pan') })
    expect(deeds()).toEqual([expect.stringContaining('Coffee'), expect.stringContaining('Bread')])
    // A goodbye takes nothing away from it.
    await reply(() => { stand.does(DIEGO, 'gift', LOAF.id, 'un pan para ti'); stand.does(DIEGO, 'goodbye', '', 'Adiós') })
    expect(deeds()).toEqual([expect.stringContaining('You gave away')])
    expect(leaving()).toHaveTextContent(/^Adiós/)
  })

  it('is nothing that was there when the talk went on', async () => {
    const before = () => { stand.does(GUIDE, 'gift', LOAF.id, 'un pan') }
    await talk(GUIDE, { bag: [LOAF.id], before })
    expect(news()).toEqual([])
  })
})

describe('saying goodbye', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })
  const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

  it('ends the talk by itself once they have answered it, and is worth something', async () => {
    const { reply, does, hears, onLeave } = await talk(GUIDE)
    await reply()
    await does('goodbye', '', '¡Adiós')
    hears('¡Adiós! ¡Hasta mañana!', 'speaking')
    expect(leaving()).toHaveTextContent(`¡Adiós+${BYE}`)
    expect(lines()).not.toBeInTheDocument()
    // They are heard out first.
    later(2 * PARTING_MS)
    expect(onLeave).not.toHaveBeenCalled()
    hears('¡Adiós! ¡Hasta mañana!')
    later(PARTING_MS / 2)
    expect(onLeave).not.toHaveBeenCalled()
    later(PARTING_MS)
    expect(onLeave).toHaveBeenCalledOnce()
  })

  it('has their own words open, and nobody walks away from the card of one', async () => {
    const { does, onLeave } = await talk(GUIDE, { opens: true })
    await does('goodbye', '', '¡Hasta mañana!')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'mañana' })) })
    expect(wordCard()).toHaveTextContent('sense of mañana')
    later(3 * PARTING_MS)
    expect(onLeave).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    later(PARTING_MS)
    expect(onLeave).toHaveBeenCalledOnce()
  })

  it('can be taken back, and brings nothing a second time', async () => {
    const { reply, does, says, hears, onLeave } = await talk(GUIDE)
    await reply()
    await does('goodbye', '', 'Adiós')
    hears('¡Adiós!')
    fireEvent.click(screen.getByRole('button', { name: 'Keep talking' }))
    later(2 * PARTING_MS)
    expect(onLeave).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'End conversation' })).toBeInTheDocument()
    says()
    expect(leaving()).toBeNull()
    await reply()
    hears('¿Sí?')
    // They can answer that, or take leave once more.
    const leave = labels(phrasebook.suggestions.leaving)
    expect(offered().slice(-leave.length - 1)).toEqual([...leave, BOOK])
    await does('goodbye', '', 'Adiós')
    expect(leaving()).toHaveTextContent(/^Adiós(?!.*\+)/)
  })

  it('is no more than a word to somebody who has only just been greeted', async () => {
    const { does } = await talk(GUIDE)
    await does('goodbye', '', 'Adiós')
    expect(leaving()).toHaveTextContent(/^Adiós(?!.*\+)/)
  })
})

describe('the words that did something', () => {
  /** A message in its bubble, which is hidden while something is read over it. */
  const message = (html: string) => { const bubble = document.createElement('div'); bubble.setAttribute('aria-hidden', 'true'); bubble.innerHTML = `<span>${html}</span>`; return bubble.firstElementChild! }

  it('are found in a message, however it is put together and whatever is laid over it', () => {
    const words = (html: string, said: string) => rangeOf(message(html), said)?.toString()
    expect(words('Hola, un pan para ti', 'un pan')).toBe('un pan')
    expect(words('<span>Hola, </span><button>un</button> <button>pan</button><small>bread</small>', 'un pan')).toBe('un pan')
    expect(words('<span>un</span><span aria-hidden="true">un</span> <span>pan</span>', 'un pan')).toBe('unun pan')
    // The last time they were said is the time that counts.
    const twice = message('Adiós, sí. ¡Adiós!')
    expect(rangeOf(twice, 'Adiós')?.startOffset).toBe(12)
    expect([words('Hola', 'Adiós'), words('Hola', '')]).toEqual([undefined, undefined])
  })
})

describe('multilingual talk session', () => {
  it('uses the visit language and variety for phrases instead of the village default', async () => {
    useLineHelpStore.getState().show({ ideas: true })
    stand = createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { cafe: 3 } })
    const guest = stand.snapshot.villages[0].npcs.find(npc => npc.guest && npc.spokenLanguages.length >= 2)!
    const homeLang = guest.spokenLanguages[1]
    expect(homeLang.languageId).not.toBe('spanish')
    answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
    await loadLanguages()
    await useWorldStore.getState().load()
    await act(async () => {
      await useWorldStore.getState().talkTo('village-1', guest.id, { inside: true, languageId: homeLang.languageId })
    })
    const activeVisit = useWorldStore.getState().visit!
    expect(activeVisit.languageId).toBe(homeLang.languageId)
    expect(activeVisit.varietyId).toBe(homeLang.varietyId)

    const onWrite = vi.fn<TakeLine>()
    render(
      <I18nProvider locale="english">
        <TalkStage replies={0} said={null}>
          <TalkHead replies={0} moment={QUIET} tools={null} whole={false} expanded={false} onExpand={vi.fn()} onLeave={vi.fn()} />
          <TalkLines moment={{ ...QUIET, theirs: { turn: 0, text: 'Hello' } }} onWrite={onWrite} />
        </TalkStage>
      </I18nProvider>,
    )
    const homePhrases = phrasesFor(phrasebook, homeLang.languageId, homeLang.varietyId)!
    const lost = homePhrases.phrase('dont-understand')!
    expect(screen.getByRole('list', { name: 'You could say' }).textContent).toContain(lost.text)
    expect(screen.getByRole('list', { name: 'You could say' }).textContent).not.toContain(phrases.phrase('dont-understand')!.text)
  })
})
