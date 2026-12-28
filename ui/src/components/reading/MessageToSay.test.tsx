// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { LookingUpContext } from './looking-up'
import { MessageToSay } from './MessageToSay'

const about = { romanized: 'marḥaban', meaning: 'Hello' }

it('is a message with what the switches want beside it, and with the keys of its owner at the end of its tools', () => {
  const view = render(<MessageToSay text="مَرْحَبًا" about={about} shown={{ meanings: true, sounds: false }} rtl><button type="button">Say it</button></MessageToSay>)
  expect(view.container.querySelector('.msg.chat-message.me.rtl')).toHaveTextContent('مَرْحَبًا')
  expect(screen.getByText('Hello')).toBeInTheDocument()
  expect(screen.queryByText('marḥaban')).toBeNull()
  expect([...view.container.querySelectorAll('.message-tools button')].at(-1)).toHaveTextContent('Say it')
  view.rerender(<MessageToSay text="مَرْحَبًا" about={about} shown={{ meanings: false, sounds: true }} rtl><button type="button">Say it</button></MessageToSay>)
  expect(screen.queryByText('Hello')).toBeNull()
  expect(screen.getByText('marḥaban')).toBeInTheDocument()
})

it('is no help with what was said to them, even where the words are the same', () => {
  const looked = { word: vi.fn(), translation: vi.fn(), allWords: vi.fn(), units: vi.fn() }
  render(<LookingUpContext value={looked}><MessageToSay text="مَرْحَبًا" about={about} shown={{ meanings: true, sounds: true }}><span /></MessageToSay></LookingUpContext>)
  fireEvent.click(screen.getByRole('button', { name: 'Translate' }))
  fireEvent.click(screen.getByRole('button', { name: 'Translate' }))
  expect(screen.getByText('Hello')).toBeInTheDocument()
  expect(looked.translation).not.toHaveBeenCalled()
  expect(looked.allWords).not.toHaveBeenCalled()
})
