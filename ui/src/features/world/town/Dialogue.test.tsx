// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import type { NpcLanguageView, VillageNpcView } from '../../../generated/contracts'
import { languageFor, loadLanguages } from '../../../platform/ipc/tauri'
import { Dialogue } from './Dialogue'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  answerNative(command => command === 'get_snapshot' ? { languages: bundledLanguages } : undefined)
  await loadLanguages()
})

afterEach(cleanup)

describe('Dialogue language switcher', () => {
  it('hides the language selector when a villager speaks only one language', () => {
    const stand = createWorldStandIn({ villages: ['oaxaca-valley'] })
    const village = stand.snapshot.villages[0]
    const npc = village.npcs.find(entry => entry.templateNpcId === 'shopkeeper')!
    const language = languageFor(village.languageId, village.varietyId)!
    render(
      <I18nProvider locale="english">
        <Dialogue
          npc={npc}
          inside={false}
          village={village}
          now={new Date('2026-12-23T12:00:00Z')}
          language={language}
          catalog={worldCatalog}
          bag={[]}
          busy={false}
          onTalk={vi.fn()}
          onOffer={vi.fn()}
          onClose={vi.fn()}
          onCover={vi.fn()}
        />
      </I18nProvider>,
    )
    expect(screen.queryByRole('combobox', { name: 'Language' })).toBeNull()
  })

  it('switches greeting, pace, button label, and submits chosen language for a bilingual villager', () => {
    const stand = createWorldStandIn({ villages: ['oaxaca-valley'] })
    const village = stand.snapshot.villages[0]
    const baseNpc = village.npcs.find(entry => entry.templateNpcId === 'shopkeeper')!
    const spanish = languageFor('spanish', 'spanish-mexico')!
    const englishDefault = languageFor('english')!
    const english = languageFor('english', englishDefault.defaultVariety)!

    const spanishView: NpcLanguageView = {
      ...baseNpc.spokenLanguages[0],
      languageId: 'spanish',
      varietyId: 'spanish-mexico',
      open: true,
      roomOpen: false,
      level: 'intermediate',
      asks: 'reason',
      pace: { ...village.pace, languageId: 'spanish', varietyId: 'spanish-mexico' },
    }
    const englishView: NpcLanguageView = {
      ...baseNpc.spokenLanguages[0],
      languageId: 'english',
      varietyId: englishDefault.defaultVariety,
      open: false,
      roomOpen: false,
      level: 'beginner',
      asks: 'sentence',
      pace: { ...village.pace, languageId: 'english', varietyId: englishDefault.defaultVariety },
    }
    const bilingualNpc: VillageNpcView = {
      ...baseNpc,
      spokenLanguages: [spanishView, englishView],
      lastLanguageId: 'spanish',
    }
    const onTalk = vi.fn()
    render(
      <I18nProvider locale="english">
        <Dialogue
          npc={bilingualNpc}
          inside={false}
          village={village}
          now={new Date('2026-12-23T12:00:00Z')}
          language={spanish}
          catalog={worldCatalog}
          bag={[]}
          busy={false}
          onTalk={onTalk}
          onOffer={vi.fn()}
          onClose={vi.fn()}
          onCover={vi.fn()}
        />
      </I18nProvider>,
    )

    // Starts on lastLanguageId (Spanish), with Spanish greeting, intermediate pace, and Keep talking.
    const select = screen.getByRole('combobox', { name: 'Language' }) as HTMLSelectElement
    expect(select.value).toBe('spanish')
    expect(document.body.textContent).toContain(spanish.greeting.text)
    expect(screen.getByRole('button', { name: 'Keep talking' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Difficulty: Intermediate/i })).toBeInTheDocument()

    // Switch dropdown to English: greeting, pace, and primary action update immediately.
    fireEvent.change(select, { target: { value: 'english' } })
    expect(select.value).toBe('english')
    expect(document.body.textContent).toContain(english.greeting.text)
    expect(screen.getByRole('button', { name: 'Talk' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Difficulty: Beginner/i })).toBeInTheDocument()

    // Pressing Talk passes the chosen language ID.
    fireEvent.click(screen.getByRole('button', { name: 'Talk' }))
    expect(onTalk).toHaveBeenCalledWith('english')
  })
})
