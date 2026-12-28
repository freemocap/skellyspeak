// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import { LOCALES } from '../../../domain/localization'
import {
  AtlasScreen,
  groupDiscoveriesByPlace,
  type AtlasDiscoveryView,
  type AtlasPlaceSummary,
  type CrossTownLeadView,
} from './AtlasScreen'

const openExternalLink = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/ipc/external-link', () => ({ openExternalLink }))

const NEW_KEYS: Record<string, string> = {
  Atlas: 'Atlas',
  Leads: 'Leads',
  'Plot on globe': 'Plot on globe',
  'Talk with neighbors to stamp places here.': 'Talk with neighbors to stamp places here.',
  '{distance} km': '{distance} km',
  '{from} → {to}': '{from} → {to}',
}

const addedKeys: string[] = []

beforeAll(() => {
  const english = LOCALES.english
  for (const [key, value] of Object.entries(NEW_KEYS)) {
    if (!Object.hasOwn(english, key)) {
      english[key] = value
      addedKeys.push(key)
    }
  }
})

afterAll(() => {
  for (const key of addedKeys) delete LOCALES.english[key]
})

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.clearAllMocks()
})

const DISCOVERIES: readonly AtlasDiscoveryView[] = [
  {
    id: 'disc-1',
    placeId: 'oaxaca',
    placeName: 'Oaxaca de Juárez',
    dossierId: 'es-oaxaca',
    factId: 'oaxaca-black-pottery',
    atlasLabel: 'Barro negro pottery',
    summary: 'Burnished black clay vessels fired in low-oxygen kilns near the valley.',
    sourceUrl: 'https://en.wikipedia.org/wiki/Barro_negro_pottery',
    unlockedAt: '2026-12-28T10:00:00Z',
  },
  {
    id: 'disc-2',
    placeId: 'oaxaca',
    placeName: 'Oaxaca de Juárez',
    dossierId: 'es-oaxaca',
    factId: 'oaxaca-mole',
    atlasLabel: 'Seven moles',
    summary: 'Local kitchens roast chiles, spices, and cacao into distinct regional sauces.',
    sourceUrl: 'https://en.wikipedia.org/wiki/Oaxaca',
    unlockedAt: '2026-12-28T11:00:00Z',
  },
  {
    id: 'disc-3',
    placeId: 'toledo',
    placeName: 'Toledo',
    dossierId: 'es-toledo',
    factId: 'toledo-damascene',
    atlasLabel: 'Damascene metalwork',
    summary: 'Artisans inlay fine gold threads into darkened steel across old-quarter workshops.',
    sourceUrl: 'https://en.wikipedia.org/wiki/Toledo,_Spain',
    unlockedAt: '2026-12-28T12:00:00Z',
  },
]

const LEADS: readonly CrossTownLeadView[] = [
  {
    id: 'lead-1',
    fromPlaceId: 'oaxaca',
    fromPlaceName: 'Oaxaca de Juárez',
    toPlaceId: 'puebla',
    toPlaceName: 'Puebla',
    distanceKm: 341,
    sharedThread: 'Mole & ceramic craft',
    hook: 'Bakers and potters in Puebla glaze tin-enameled Talavera tiles.',
    status: 'pinned',
    pinnedAt: '2026-12-28T11:15:00Z',
    resolvedAt: null,
  },
  {
    id: 'lead-2',
    fromPlaceId: 'toledo',
    fromPlaceName: 'Toledo',
    toPlaceId: 'segovia',
    toPlaceName: 'Segovia',
    distanceKm: 162,
    sharedThread: 'Roman stonework',
    hook: 'A granite aqueduct still arches over the plaza in Segovia.',
    status: 'resolved',
    pinnedAt: '2026-12-27T11:15:00Z',
    resolvedAt: '2026-12-28T09:00:00Z',
  },
]

describe('AtlasScreen', () => {
  it('renders nothing when closed', () => {
    render(
      <I18nProvider locale="english">
        <AtlasScreen open={false} discoveries={DISCOVERIES} leads={LEADS} onSelectPlace={vi.fn()} onClose={vi.fn()} />
      </I18nProvider>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a concise empty state and one-row header when no discoveries are stamped', () => {
    const onClose = vi.fn()
    render(
      <I18nProvider locale="english">
        <AtlasScreen open discoveries={[]} leads={[]} onSelectPlace={vi.fn()} onClose={onClose} />
      </I18nProvider>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Atlas' })
    const header = dialog.querySelector('header')
    expect(header).toHaveClass('one-row')
    expect(within(dialog).getByText('Talk with neighbors to stamp places here.')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('groups discovered facts by visited place and opens Wikipedia provenance links', () => {
    render(
      <I18nProvider locale="english">
        <AtlasScreen open discoveries={DISCOVERIES} leads={[]} onSelectPlace={vi.fn()} onClose={vi.fn()} />
      </I18nProvider>,
    )

    const placesRegion = screen.getByRole('region', { name: 'Places' })
    expect(within(placesRegion).getByRole('heading', { name: 'Oaxaca de Juárez' })).toBeInTheDocument()
    expect(within(placesRegion).getByRole('heading', { name: 'Toledo' })).toBeInTheDocument()
    expect(within(placesRegion).getByText('Barro negro pottery')).toBeInTheDocument()
    expect(within(placesRegion).getByText(/Burnished black clay vessels/)).toBeInTheDocument()

    const wikiButtons = within(placesRegion).getAllByRole('button', { name: 'Wikipedia' })
    expect(wikiButtons).toHaveLength(3)
    fireEvent.click(wikiButtons[0])
    expect(openExternalLink).toHaveBeenCalledWith('https://en.wikipedia.org/wiki/Barro_negro_pottery')
  })

  it('renders active cross-town leads, filters out resolved leads, and plots on globe', () => {
    const onSelectPlace = vi.fn()
    render(
      <I18nProvider locale="english">
        <AtlasScreen open discoveries={DISCOVERIES} leads={LEADS} onSelectPlace={onSelectPlace} onClose={vi.fn()} />
      </I18nProvider>,
    )

    const leadsRegion = screen.getByRole('region', { name: 'Leads' })
    expect(within(leadsRegion).getByText('Oaxaca de Juárez → Puebla')).toBeInTheDocument()
    expect(within(leadsRegion).getByText('341 km')).toBeInTheDocument()
    expect(within(leadsRegion).getByText('Mole & ceramic craft')).toBeInTheDocument()
    expect(within(leadsRegion).getByText(/Talavera tiles/)).toBeInTheDocument()
    expect(within(leadsRegion).queryByText(/Segovia/)).not.toBeInTheDocument()

    fireEvent.click(within(leadsRegion).getByRole('button', { name: 'Plot on globe' }))
    expect(onSelectPlace).toHaveBeenCalledWith('puebla')
  })

  it('supports pre-grouped AtlasPlaceSummary inputs and groupDiscoveriesByPlace helper', () => {
    const grouped = groupDiscoveriesByPlace(DISCOVERIES)
    expect(grouped.map(group => [group.placeId, group.discoveries.length])).toEqual([
      ['oaxaca', 2],
      ['toledo', 1],
    ])

    const summaries: readonly AtlasPlaceSummary[] = [
      { ...grouped[0], countryLabel: 'Mexico' },
    ]
    render(
      <I18nProvider locale="english">
        <AtlasScreen open discoveries={[]} places={summaries} leads={[]} onSelectPlace={vi.fn()} onClose={vi.fn()} />
      </I18nProvider>,
    )

    expect(screen.getByText('Mexico')).toBeInTheDocument()
    expect(screen.getByText('Seven moles')).toBeInTheDocument()
  })
})
