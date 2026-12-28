// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeAll, expect, it, vi } from 'vitest'
import { SkillListView } from './SkillsPage'
import { skillDemo } from '../../domain/learning/catalog/skillDemo'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useSkillNavigationStore } from '../../state/navigation/skill-navigation'
vi.mock('../../platform/ipc/effort', () => ({ getEffortReport: vi.fn(async (target: string) => ({ target, activity: [], entries: [], next: null })) }))
beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }; HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') } })
const handlers = () => ({ refresh: vi.fn(), save: vi.fn().mockResolvedValue(undefined), saving: false, onPractice: vi.fn(), onExplain: vi.fn() })
it('starts the inspected skill with its language and variety and keeps admission errors visible', async () => {
  const actions=handlers()
  actions.onPractice.mockRejectedValueOnce(new Error('Conversation changed')).mockResolvedValueOnce(undefined)
  render(<SkillListView languageName="Spanish" snapshot={skillDemo} initialVariety="unpractised-variety" demonstration={false} {...actions} />)
  fireEvent.click(document.querySelector('[data-reward-skill="people_places"]')!)
  fireEvent.click(screen.getByRole('button',{name:'Open guide'}))
  fireEvent.click(screen.getByRole('button',{name:'Practice in chat'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Conversation changed')
  expect(actions.save).not.toHaveBeenCalled()
  expect(actions.onPractice).toHaveBeenCalledWith(skillDemo.target, 'unpractised-variety', 'people_places')
  fireEvent.click(screen.getByRole('button',{name:'Practice in chat'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
})

it('opens a skill as its own page with the guide expanded and returns to the overview', () => {
  useNavigationStore.setState(useNavigationStore.getInitialState())
  render(<SkillListView languageName="Spanish" snapshot={skillDemo} initialVariety="unpractised-variety" demonstration {...handlers()} />)
  expect(screen.getByRole('heading', { level: 1, name: 'Spanish progress' })).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Skills' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(document.querySelector('[data-reward-skill="people_places"]')!)
  fireEvent.click(screen.getByRole('button',{name:'Open guide'}))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('region', { name: 'People, things, and places' })).toBeVisible()
  expect(screen.queryByText('Skill guide')).not.toBeInTheDocument()
  expect(document.querySelector('.skill-guide-panel')).toBeVisible()
  // The same head stands over it, with the way back in place of the tabs.
  expect(screen.getByRole('heading', { level: 1, name: 'Spanish progress' })).toBeVisible()
  expect(screen.queryByRole('tab')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'All Spanish skills' }))
  expect(screen.queryByRole('region', { name: 'People, things, and places' })).toBeNull()
  expect(screen.getByRole('tab', { name: 'Skills' })).toBeVisible()
})

it('shows XP and Effort as tabs of the same page, and opens a requested skill', async () => {
  useNavigationStore.setState(useNavigationStore.getInitialState())
  render(<SkillListView languageName="Spanish" snapshot={skillDemo} initialVariety="unpractised-variety" demonstration {...handlers()} />)
  fireEvent.click(screen.getByRole('tab', { name: 'XP' }))
  expect(useNavigationStore.getState().progressTab).toBe('xp')
  expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.firstChild?.textContent)).toEqual(['All languages', 'Spanish XP'])
  expect(screen.getByRole('heading', { level: 3, name: 'By skill' })).toBeVisible()
  expect(screen.getByRole('heading', { level: 3, name: 'XP history' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'How skills work' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Effort' }))
  expect(screen.getByRole('heading', { level: 2, name: /^Spanish effort/ })).toBeVisible()
  expect(await screen.findByText('A message you edited and sent again with different wording.')).toBeInTheDocument()
  act(() => useSkillNavigationStore.getState().explore({ target: skillDemo.target, skillId: 'people_places' }))
  expect(await screen.findByRole('region', { name: 'People, things, and places' })).toBeVisible()
})
