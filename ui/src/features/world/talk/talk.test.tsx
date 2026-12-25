// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { askingPrice } from '../../../domain/world/economy'
import { asking, phrasesFor } from '../../../domain/world/phrasebook'
import { QUIET, type TalkMoment } from '../../../domain/world/talk'
import type { Difficulty } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useWorldStore } from '../../../state/world/world'
import { TalkAside } from './TalkAside'
import { TalkHead } from './TalkHead'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const [KEEPER, GUIDE] = ['village-1:shopkeeper', 'village-1:guide']
const { behavioralShaping: policy, phrasebook, templates } = worldCatalog
const [LOAF] = templates.shop_items
const phrases = phrasesFor(phrasebook, 'spanish', 'spanish-mexico')!
const nameOf = (villager: string) => worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!.residents.find(person => person.villager === villager)!.name
const price = askingPrice(policy, LOAF.base_cost)

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

/** The top and the foot of a conversation's window, over whatever has been said in it. */
async function talk(npcId: string, { errand = null, difficulty = null, ...options }: StandInOptions & { errand?: string | null; difficulty?: Difficulty | null } = {}) {
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], ...options })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
  await act(async () => { await useWorldStore.getState().talkTo('village-1', npcId, errand, difficulty) })
  const [onWrite, onLeave, onExpand] = [vi.fn<(text: string, whole: boolean) => void>(), vi.fn(), vi.fn()]
  const both = (replies: number, moment: TalkMoment) => <I18nProvider locale="english">
    <TalkHead replies={replies} moment={moment} tools={null} whole={false} expanded={false} onExpand={onExpand} onWrite={onWrite} onLeave={onLeave} />
    <TalkAside replies={replies} moment={moment} onWrite={onWrite} onLeave={onLeave} />
  </I18nProvider>
  const view = render(both(0, QUIET))
  let replies = 0
  return {
    onWrite, onLeave,
    hears: (text: string) => view.rerender(both(replies, { ...QUIET, theirs: { turn: replies, text } })),
    reply: async () => { stand.understand(npcId); view.rerender(both(++replies, QUIET)); await waitFor(() => expect(useWorldStore.getState().snapshot).toEqual(stand.snapshot)) },
  }
}
const lines = () => screen.queryByRole('list')
const goodbye = () => screen.queryByText('Say goodbye')

describe('a conversation in the village', () => {
  it('says who it is with, and counts it through to the goodbye', async () => {
    const { reply, onLeave } = await talk(GUIDE)
    expect(screen.getByRole('banner')).toHaveTextContent(nameOf('guide'))
    const marks = () => screen.getByRole('button', { name: /^Replies on this visit/ })
    const whole = stand.snapshot.villages[0].npcs.find(npc => npc.id === GUIDE)!.visitReplies
    for (let said = 1; said <= whole; said += 1) {
      expect(goodbye()).not.toBeInTheDocument()
      await reply()
      expect(marks()).toHaveAccessibleName(`Replies on this visit: ${said} of ${whole}`)
    }
    expect(screen.getByRole('banner').querySelectorAll('[data-mark=drop]')).toHaveLength(whole)
    fireEvent.click(goodbye()!)
    expect(onLeave).toHaveBeenCalledOnce()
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
    const { onWrite } = await talk(GUIDE)
    const open = () => { fireEvent.click(screen.getByRole('button', { name: 'First words' })); return screen.getByRole('dialog', { name: 'First words' }) }
    const words = open()
    fireEvent.click(within(words).getByRole('button', { name: /^Mucho gusto/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Mucho gusto', true)
    expect(words).not.toBeInTheDocument()
    // A line with a word missing at its end leaves the learner to finish it.
    fireEvent.click(within(open()).getByRole('button', { name: /^Me llamo/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Me llamo ', false)
  })
})

describe('what the learner could say', () => {
  it('answers the line somebody began with, once it has been said', async () => {
    const { hears, onWrite } = await talk(GUIDE)
    // It keeps its place until then, so that nothing jumps.
    expect(lines()!.closest('[data-waiting]')).not.toBeNull()
    const meet = phrases.openers.find(opener => opener.id === 'guide-arrival')!
    hears(meet.text)
    expect(lines()!.closest('[data-waiting]')).toBeNull()
    expect(within(lines()!).getAllByRole('button').map(button => button.textContent)).toEqual(meet.answers.map(({ text, meaning }) => text + meaning))
    fireEvent.click(within(lines()!).getAllByRole('button')[0])
    expect(onWrite).toHaveBeenCalledExactlyOnceWith('Sí', true)
  })

  it('is a way of saying so when they cannot follow anything else', async () => {
    const { hears } = await talk(GUIDE)
    hears('La plaza está llena de gente hoy.')
    expect(within(lines()!).getAllByRole('button').map(button => button.textContent)).toEqual(phrases.lost.map(({ text, meaning }) => text + meaning))
  })

  it('is their own business from the middle levels on', async () => {
    const { hears } = await talk(GUIDE, { difficulty: 'intermediate' })
    hears('La plaza está llena de gente hoy.')
    expect(lines()).not.toBeInTheDocument()
  })
})

describe('over the thorns', () => {
  const nth = (villager: string) => `village-1:${villager}`
  const thorns = () => document.querySelectorAll('.room-thorn:not(.letting-go)').length

  it('one clump goes with every reply they understand, and the sign counts along', async () => {
    const { reply } = await talk(nth('barista'), { cleared: { cafe: 5 } })
    expect(screen.getByRole('banner')).toHaveTextContent(`${nameOf('barista')} has lost track of time.`)
    expect(screen.getByRole('button', { name: 'Thorns: 5 of 8 patches gone' })).toBeInTheDocument()
    expect(thorns()).toBe(3)
    await reply()
    expect(thorns()).toBe(2)
    expect(document.querySelectorAll('.room-thorn.letting-go')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Thorns: 6 of 8 patches gone' })).toBeInTheDocument()
  })

  it('whoever is free clears them somewhere else', async () => {
    const { reply } = await talk(GUIDE)
    expect(thorns()).toBe(0)
    expect(screen.getByRole('button', { name: 'Thorns: 0 of 8 patches gone' })).toBeInTheDocument()
    await reply()
    expect(screen.getByRole('button', { name: 'Thorns: 1 of 8 patches gone' })).toBeInTheDocument()
  })
})

describe('coming for something in the shop', () => {
  it('has the sentence at hand, and sells it for less once it was understood', async () => {
    const { hears, reply, onWrite } = await talk(KEEPER, { errand: LOAF.id, coins: 200 })
    hears('¡Hola! ¿Qué le doy?')
    const { text } = asking(phrasebook, 'spanish', 'spanish-mexico', LOAF.id)!
    fireEvent.click(within(lines()!).getAllByRole('button')[0])
    expect(onWrite).toHaveBeenCalledExactlyOnceWith(text, true)
    await reply()
    fireEvent.click(screen.getByRole('button', { name: `Buy it: ${LOAF.label}, ${price} coins` }))
    expect(await screen.findByText(`In your bag: ${LOAF.label}`)).toBeInTheDocument()
    expect(native.asked('purchase_shop_item')).toMatchObject([{ input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'target_language' } }])
  })

  it('says how much is missing when it cannot be paid for yet', async () => {
    const dearest = templates.shop_items.filter(item => item.required_shop_tier === 1).sort((a, b) => b.base_cost - a.base_cost)[0]
    const { reply } = await talk(KEEPER, { errand: dearest.id, coins: 0 })
    await reply()
    expect(screen.queryByRole('button', { name: /^Buy it/ })).not.toBeInTheDocument()
    expect(screen.getByText(new RegExp(`more coins? for: ${dearest.label}$`))).toBeInTheDocument()
  })
})
