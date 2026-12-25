// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog, type WorldStandIn } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { askingPrice } from '../../domain/world/economy'
import { asking } from '../../domain/world/phrasebook'
import type { EffortProgress } from '../../generated/contracts'
import { loadLanguages } from '../../platform/ipc/tauri'
import { EffortProgressContext } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useWorldStore } from '../../state/world/world'
import { VisitStrip } from './VisitStrip'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const KEEPER = 'village-1:shopkeeper'
const { behavioralShaping: policy, templates } = worldCatalog
const [LOAF] = templates.shop_items
const name = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!.residents.find(person => person.villager === 'shopkeeper')!.name
const price = askingPrice(policy, LOAF.base_cost)
const messagePay = policy.economy_rewards.coins_per_message
const finishPay = policy.economy_rewards.coins_per_finished_visit
const { replies: WHOLE } = policy.visits

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 0 })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
})

/** The strip over a chat with the shopkeeper. `understood` counts the replies that were,
 * and each of them has been answered. */
function show(contactId: string | null = `contact-${KEEPER}`, active = true) {
  const onWrite = vi.fn<(text: string, whole: boolean) => void>()
  const strip = (understood: number) => <I18nProvider locale="english">
    <EffortProgressContext value={{ target: 'spanish', value: { partnerUnderstood: understood, revisionsSent: 0 } as EffortProgress, error: null, arrived: [], effects: true }}><VisitStrip contactId={contactId} replies={understood} active={active} onWrite={onWrite} /></EffortProgressContext>
  </I18nProvider>
  const view = render(strip(0))
  let replies = 0
  return { ...view, onWrite, rerenderWith: (said: number) => view.rerender(strip(said)), reply: async () => { stand.understand(KEEPER); view.rerender(strip(++replies)); await waitFor(() => expect(useWorldStore.getState().snapshot).toEqual(stand.snapshot)) } }
}
const strip = () => screen.queryByRole('complementary', { name: 'Oaxaca Valley' })
const drops = () => strip()!.querySelectorAll('[data-mark=drop]').length
/** What the marks say about themselves. */
const account = () => {
  const sign = screen.getByRole('button', { name: /^Replies on this visit/ })
  fireEvent.mouseEnter(sign.parentElement!)
  return document.getElementById(sign.getAttribute('aria-describedby')!)!
}

describe('over a chat', () => {
  it('shows for somebody from a village, and for nobody else', async () => {
    const stranger = show('contact-of-somebody-else')
    expect(strip()).not.toBeInTheDocument()
    stranger.unmount()
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    const hidden = show(undefined, false)
    expect(strip()).not.toBeInTheDocument()
    hidden.unmount()
    show()
    expect(strip()).toHaveTextContent(name)
  })

  it('counts what this visit earned, from the first reply on', async () => {
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    const { reply } = show()
    expect(strip()).toHaveTextContent(`${name} needs a new awning.`)
    expect(drops()).toBe(0)
    await reply()
    expect(drops()).toBe(1)
    await reply()
    expect(drops()).toBe(2)
    expect(account()).toHaveTextContent(`Message × 2${2 * messagePay}`)
  })

  it('also counts for a chat that was opened without walking there', async () => {
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    useWorldStore.getState().endVisit()
    const { reply } = show()
    await reply()
    expect(drops()).toBe(1)
  })

  it('marks a reply that was not understood as said, but not as a drop', async () => {
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    const { rerenderWith } = show()
    rerenderWith(2)
    expect(strip()!.querySelectorAll('[data-mark=said]')).toHaveLength(2)
    expect(drops()).toBe(0)
  })

  it('leads back to the village they live in', async () => {
    useNavigationStore.setState({ page: 'guided' })
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Oaxaca Valley' }))
    expect(useNavigationStore.getState().page).toBe('world')
    expect(useWorldStore.getState().bound).toBe('village-1')
  })
})

describe('a visit', () => {
  beforeEach(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })

  it('shows how far it has got, and offers the goodbye once it is due', async () => {
    const { reply } = show()
    const marks = () => screen.getByRole('button', { name: /^Replies on this visit/ })
    expect(marks()).toHaveAccessibleName(`Replies on this visit: 0 of ${WHOLE}`)
    for (let said = 1; said < WHOLE; said += 1) await reply()
    expect(marks()).toHaveAccessibleName(`Replies on this visit: ${WHOLE - 1} of ${WHOLE}`)
    expect(screen.queryByRole('button', { name: 'Say goodbye' })).not.toBeInTheDocument()
    await reply()
    expect(marks().querySelectorAll('[data-said]')).toHaveLength(WHOLE)
    expect(strip()).toHaveTextContent('Or stay and talk as long as you like.')
    expect(drops()).toBe(WHOLE)
    expect(account()).toHaveTextContent(`Finished visit${finishPay}`)
    // Staying is fine, and never asks for more than the visit had.
    await reply()
    expect(marks()).toHaveAccessibleName(`Replies on this visit: ${WHOLE} of ${WHOLE}`)
    fireEvent.click(screen.getByRole('button', { name: 'Say goodbye' }))
    expect(useNavigationStore.getState().page).toBe('world')
    // That is the end of it: the village has somebody to say goodbye to.
    expect(useWorldStore.getState()).toMatchObject({ visit: null, parting: { npcId: KEEPER, replies: WHOLE + 1 } })
  })

  it('has the first words at hand, and writes the one that is pressed', async () => {
    const { onWrite } = show()
    fireEvent.click(screen.getByRole('button', { name: 'First words' }))
    const words = screen.getByRole('dialog', { name: 'First words' })
    fireEvent.click(within(words).getByRole('button', { name: /^Mucho gusto/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Mucho gusto', true)
    // A line with a word missing at its end leaves the learner to finish it.
    fireEvent.click(within(words).getByRole('button', { name: /^Me llamo/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Me llamo ', false)
    // Writing goes on beside it, so only its own button or Escape puts it away.
    fireEvent.pointerDown(document.body)
    expect(words).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First words', expanded: true }))
    expect(words).not.toBeInTheDocument()
  })
})

describe('with something to ask for', () => {
  beforeEach(async () => {
    stand = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 20 })
    await useWorldStore.getState().refresh()
    await useWorldStore.getState().talkTo('village-1', KEEPER, LOAF.id)
  })
  const buy = () => screen.queryByRole('button', { name: `Buy it: ${LOAF.label}, ${price} coins` })

  it('offers it once the shopkeeper has understood, at the lower price', async () => {
    const { reply, onWrite } = show()
    const { text } = asking(worldCatalog.phrasebook, 'spanish', 'spanish-mexico', LOAF.id)!
    fireEvent.click(screen.getByRole('button', { name: `Ask for it: ${LOAF.label}: ${text}` }))
    expect(onWrite).toHaveBeenCalledExactlyOnceWith(text, true)
    expect(buy()).not.toBeInTheDocument()
    await reply()
    fireEvent.click(buy()!)
    expect(await screen.findByText(`In your bag: ${LOAF.label}`)).toBeInTheDocument()
    expect(buy()).not.toBeInTheDocument()
    expect(native.asked('purchase_shop_item')).toMatchObject([{ input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'target_language' } }])
    expect(stand.snapshot.coinBalance).toBe(20 + messagePay - price)
    // Paying for it takes nothing off what the visit brought.
    expect(drops()).toBe(1)
  })

  it('says how much is missing while there is too little', async () => {
    const dear = templates.shop_items.filter(item => item.required_shop_tier === 1).at(-1)!
    stand = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 0 })
    await useWorldStore.getState().refresh()
    await useWorldStore.getState().talkTo('village-1', KEEPER, dear.id)
    const missing = askingPrice(policy, dear.base_cost) - messagePay
    expect(missing).toBeGreaterThan(0)
    const { reply } = show()
    await reply()
    expect(strip()).toHaveTextContent(`${missing} more coin${missing === 1 ? '' : 's'} for: ${dear.label}`)
  })

  it('keeps offering it when the purchase is turned down', async () => {
    const { reply } = show()
    await reply()
    native.refuse('purchase_shop_item', 'Ask the shopkeeper for it first.')
    fireEvent.click(buy()!)
    await waitFor(() => expect(useWorldStore.getState().error).toBe('Ask the shopkeeper for it first.'))
    expect(buy()).toBeEnabled()
    expect(screen.queryByText(/^In your bag/)).not.toBeInTheDocument()
  })
})
