// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative } from '../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog, type WorldStandIn } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import type { TakeLine } from '../../domain/conversation/answer-ways'
import type { EffortProgress } from '../../generated/contracts'
import { loadLanguages } from '../../platform/ipc/tauri'
import { EffortProgressContext } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useWorldStore } from '../../state/world/world'
import { VisitStrip } from './VisitStrip'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const KEEPER = 'village-1:shopkeeper'
const { behavioralShaping: policy } = worldCatalog
const name = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!.residents.find(person => person.villager === 'shopkeeper')!.name
const { replies: WHOLE } = policy.visits

let stand: WorldStandIn
beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 0 })
  answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  await useWorldStore.getState().load()
})

/** The strip over a chat with the shopkeeper. `understood` counts the replies that were,
 * and each of them has been answered. */
function show(contactId: string | null = `contact-${KEEPER}`, active = true) {
  const onWrite = vi.fn<TakeLine>()
  const strip = (understood: number) => <I18nProvider locale="english">
    <EffortProgressContext value={{ target: 'spanish', value: { partnerUnderstood: understood, revisionsSent: 0 } as EffortProgress, error: null, arrived: [], effects: true }}><VisitStrip contactId={contactId} replies={understood} active={active} onWrite={onWrite} /></EffortProgressContext>
  </I18nProvider>
  const view = render(strip(0))
  let replies = 0
  return { ...view, onWrite, reply: async () => { stand.understand(KEEPER); view.rerender(strip(++replies)); await waitFor(() => expect(useWorldStore.getState().snapshot).toEqual(stand.snapshot)) } }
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

  it('says what is going on with them, and how far the thorns are gone where they are stuck', async () => {
    await useWorldStore.getState().talkTo('village-1', KEEPER)
    const keeper = show()
    expect(strip()).toHaveTextContent(`${name} needs a new awning.`)
    expect(screen.queryByRole('button', { name: /^Brambles: / })).not.toBeInTheDocument()
    keeper.unmount()
    await useWorldStore.getState().talkTo('village-1', 'village-1:barista')
    show('contact-village-1:barista')
    expect(screen.getByRole('button', { name: /^Brambles: 0 of / })).toBeInTheDocument()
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

  it('is over after the last thing they had to say, and ends on the way back', async () => {
    const { reply } = show()
    for (let said = 1; said < WHOLE; said += 1) await reply()
    expect(strip()).toHaveTextContent('needs a new awning.')
    await reply()
    expect(strip()).toHaveTextContent('Say goodbye when you go.')
    // Staying is fine.
    await reply()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Oaxaca Valley' }))
    expect(useNavigationStore.getState().page).toBe('world')
    // The village has somebody to say goodbye to.
    expect(useWorldStore.getState()).toMatchObject({ visit: null, parting: { npcId: KEEPER, replies: WHOLE + 1 } })
  })

  it('has the first words at hand, and writes the one that is pressed', async () => {
    const { onWrite } = show()
    fireEvent.click(screen.getByRole('button', { name: 'First words' }))
    const words = screen.getByRole('dialog', { name: 'First words' })
    fireEvent.click(within(words).getByRole('button', { name: 'Say: Mucho gusto' }))
    expect(onWrite).toHaveBeenLastCalledWith('Mucho gusto', true, expect.objectContaining({ meaning: 'Nice to meet you' }))
    // A line with a word missing at its end leaves the learner to finish it.
    fireEvent.click(within(words).getByRole('button', { name: /^Say: Me llamo/ }))
    expect(onWrite).toHaveBeenLastCalledWith('Me llamo …', false, expect.objectContaining({ meaning: 'My name is …' }))
    // Writing goes on beside it, so only its own button or Escape puts it away.
    fireEvent.pointerDown(document.body)
    expect(words).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First words', expanded: true }))
    expect(words).not.toBeInTheDocument()
  })
})
