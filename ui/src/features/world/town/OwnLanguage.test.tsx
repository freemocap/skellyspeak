// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { VillageView } from '../../../generated/contracts'
import { OwnLanguage } from './OwnLanguage'

const openExternalLink = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/ipc/external-link', () => ({ openExternalLink }))
const village = (id: string, globeLat: number, globeLon: number, languageId: string) => ({ id, globeLat, globeLon, languageId }) as VillageView
const open = ['english', 'spanish', 'russian']

it('says why nobody talks in the language of the place, and stays away once it is closed', () => {
  const view = render(<OwnLanguage village={village('nairobi', -1.29, 36.82, 'spanish')} language="Spanish" open={open} />)
  expect(screen.getByRole('complementary', { name: 'The language of this place' })).toHaveTextContent('Kiswahili')
  expect(screen.getByText('Not supported yet: they speak Spanish.')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'How to add a language' }))
  expect(openExternalLink).toHaveBeenCalledWith(expect.stringContaining('content/languages'))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(view.container).toBeEmptyDOMElement()
  view.unmount()
  expect(render(<OwnLanguage village={village('nairobi', -1.29, 36.82, 'spanish')} language="Spanish" open={open} />).container).toBeEmptyDOMElement()
})

it('is not there where people talk in a language of their own', () => {
  expect(render(<OwnLanguage village={village('oaxaca', 17.06, -96.72, 'spanish')} language="Spanish" open={open} />).container).toBeEmptyDOMElement()
})

it('does not blame the app where it can talk in the language by now', () => {
  render(<OwnLanguage village={village('moscow', 55.75, 37.62, 'english')} language="English" open={open} />)
  expect(screen.getByText('They still speak English: you met before their language was added.')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'How to add a language' })).toBeNull()
})
