// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog, type WorldStandIn } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { askingPrice } from '../../domain/world/economy'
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
const understoodPay = policy.economy_rewards.coins_per_understood_turn
const meetingPay = policy.economy_rewards.coins_per_first_meeting

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 0 })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
})

/** The strip over a chat with the shopkeeper. `understood` counts the replies that were. */
function show(contactId: string | null = `contact-${KEEPER}`, active = true) {
  const strip = (understood: number) => <I18nProvider locale="english">
    <EffortProgressContext value={{ target: 'spanish', value: { partnerUnderstood: understood, revisionsSent: 0 } as EffortProgress, error: null, arrived: [], effects: true }}><VisitStrip contactId={contactId} active={active} /></EffortProgressContext>
  </I18nProvider>
  const view = render(strip(0))
  let replies = 0
  return { ...view, reply: async () => { stand.understand(KEEPER); view.rerender(strip(++replies)); await waitFor(() => expect(useWorldStore.getState().snapshot).toEqual(stand.snapshot)) } }
}
const strip = () => screen.queryByRole('complementary', { name: 'Oaxaca Valley' })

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
    stand.understand(KEEPER)
    await useWorldStore.getState().refresh()
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    const { reply } = show()
    expect(strip()).toHaveTextContent(`Every reply ${name} understands earns coins.`)
    await reply()
    expect(screen.getByRole('img', { name: `Earned on this visit: ${understoodPay} coins` })).toBeInTheDocument()
    expect(strip()).not.toHaveTextContent('earns coins.')
    await reply()
    expect(screen.getByRole('img', { name: `Earned on this visit: ${2 * understoodPay} coins` })).toBeInTheDocument()
  })

  it('also counts for a chat that was opened without walking there', async () => {
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    useWorldStore.getState().endVisit()
    const { reply } = show()
    await reply()
    expect(screen.getByRole('img', { name: `Earned on this visit: ${understoodPay + meetingPay} coins` })).toBeInTheDocument()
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

describe('with something to ask for', () => {
  beforeEach(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER, LOAF.id) })
  const buy = () => screen.queryByRole('button', { name: `Buy it: ${LOAF.label}, ${price} coins` })

  it('offers it once the shopkeeper has understood, at the lower price', async () => {
    const { reply } = show()
    expect(strip()).toHaveTextContent(`Ask for it: ${LOAF.label}`)
    expect(buy()).not.toBeInTheDocument()
    await reply()
    fireEvent.click(buy()!)
    expect(await screen.findByText(`In your bag: ${LOAF.label}`)).toBeInTheDocument()
    expect(buy()).not.toBeInTheDocument()
    expect(native.asked('purchase_shop_item')).toMatchObject([{ input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'target_language' } }])
    expect(stand.snapshot.coinBalance).toBe(understoodPay + meetingPay - price)
    // Paying for it takes nothing off what the visit earned.
    expect(screen.getByRole('img', { name: `Earned on this visit: ${understoodPay + meetingPay} coins` })).toBeInTheDocument()
  })

  it('says how much is missing while there is too little', async () => {
    const dear = templates.shop_items.filter(item => item.required_shop_tier === 1).at(-1)!
    await useWorldStore.getState().talkTo('village-1', KEEPER, dear.id)
    const missing = askingPrice(policy, dear.base_cost) - understoodPay - meetingPay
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
