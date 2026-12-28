// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { LineToSay } from './LineToSay'

const voice = vi.hoisted(() => ({ playing: false, onToggle: vi.fn() }))
const read = vi.hoisted(() => vi.fn())
vi.mock('./useReadAloud', () => ({ useReadAloud: (text: string) => { read(text); return voice } }))
const about = { romanized: 'ma‘a s-salāma', meaning: 'Goodbye' }

it('can be heard, and shows how it is read and what it means as far as somebody wants that', () => {
  const view = render(<LineToSay text="مع السلامة" about={about} shown={{ meanings: true, sounds: true }} lang="ar" dir="rtl" />)
  screen.getByRole('button', { name: 'Read aloud: مع السلامة' }).click()
  expect(voice.onToggle).toHaveBeenCalledOnce()
  expect(screen.getByText('ma‘a s-salāma · Goodbye')).toBeInTheDocument()
  view.rerender(<LineToSay text="مع السلامة" about={about} shown={{ meanings: false, sounds: true }} lang="ar" dir="rtl" />)
  expect(screen.queryByText(/Goodbye/)).toBeNull()
  view.rerender(<LineToSay text="مع السلامة" about={about} shown={{ meanings: false, sounds: false }} lang="ar" dir="rtl" />)
  expect(view.container.querySelector('small')).toBeNull()
  expect(view.container.querySelector('.answer-text')).toHaveAttribute('dir', 'rtl')
})

it('is read out without the mark for what is missing', () => {
  render(<LineToSay text="Me llamo …" aloud="Me llamo" shown={{ meanings: true, sounds: true }} />)
  expect(read).toHaveBeenLastCalledWith('Me llamo')
})
