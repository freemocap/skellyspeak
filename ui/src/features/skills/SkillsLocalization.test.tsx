// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { LOCALES, t } from '../../domain/localization'
import { skillDemo } from '../../domain/learning/catalog/skillDemo'
import { SkillOverview } from './overview/SkillOverview'
import { SkillEvidenceRecord } from './evidence/SkillEvidenceRecord'
import type { SkillRecord } from '../../domain/learning/evidence/skills'

it.each(Object.keys(LOCALES))('renders translated categories, skill labels and criteria in %s', locale => {
  const node = skillDemo.catalog.find(item => item.id === 'people_places')!
  render(<I18nProvider locale={locale}><SkillOverview node={node} snapshot={skillDemo}>{null}</SkillOverview></I18nProvider>)
  expect(screen.getByRole('heading', { name: t(locale, node.label) })).toBeVisible()
  expect(screen.getByText(t(locale, node.criterion))).toBeVisible()
})
it('translates assessment and assistance labels while preserving source quotations and rationale', () => {
  const snapshot = structuredClone(skillDemo)
  const record: SkillRecord = { attempt_id: 'a', session_id: 's', turn_id: 1, message_id: 1, replaces_message_id: null, construct_registry_hash: snapshot.construct_registry_hash, mapping_error: null, support_step: null, chat_id: 'c', learner_id: snapshot.learner_id, target: snapshot.target, native: 'english', source: 'Ese café', input: { modality: 'text', suggestion: true, scaffold: false, revision: false }, at_secs: 100, model: 'fixture', provider_mode: 'custom', catalog_version: snapshot.catalog_version, prompt_version: 'fixture', status: 'complete', assessment: { judgments: [{ skill_id: 'people_places', presence: 'direct', quotes: ['Ese café'], rationale: 'Original assessment text.' }] }, error: null }
  snapshot.records = [record]
  render(<I18nProvider locale="german"><SkillEvidenceRecord record={record} judgment={record.assessment!.judgments[0]} snapshot={snapshot}>{null}</SkillEvidenceRecord></I18nProvider>)
  expect(screen.getByText('Direkte Verwendung')).toBeVisible()
  expect(screen.getByText(/Vorgeschlagene Formulierung/)).toBeVisible()
  expect(screen.getByText('Original assessment text.')).toBeVisible()
  expect(screen.getAllByText('Ese café').length).toBeGreaterThan(0)
})
