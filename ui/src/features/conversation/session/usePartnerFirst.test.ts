// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const fault = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: fault }))
import { usePartnerFirst } from './usePartnerFirst'

const start = vi.fn<() => Promise<void>>()
beforeEach(() => { fault.mockReset(); start.mockReset().mockResolvedValue(undefined) })

type Chat = Parameters<typeof usePartnerFirst>[0]
function open(chat: Partial<Chat> = {}) {
  const now: Chat = { chatId: 'before', begun: true, start, ...chat }
  const { result, rerender } = renderHook((props: Chat) => usePartnerFirst(props), { initialProps: now })
  return {
    greet: (id: string) => act(() => result.current.greet(id)),
    turnTo: (next: Partial<Chat>) => act(async () => { rerender(Object.assign(now, next, {})) }),
    arriving: () => result.current.arriving,
  }
}

it('has them speak once their chat has been read and nothing was said in it', async () => {
  const chat = open()
  await chat.turnTo({ chatId: 'keeper', begun: null })
  chat.greet('keeper')
  // Until native has answered, nobody knows whether there is anything to pick up.
  expect(chat.arriving()).toBe(true)
  expect(start).not.toHaveBeenCalled()
  await chat.turnTo({ begun: false })
  expect(start).toHaveBeenCalledOnce()
  expect(chat.arriving()).toBe(true)
  await chat.turnTo({ begun: true })
  expect(chat.arriving()).toBe(false)
  expect(start).toHaveBeenCalledOnce()
})

it('leaves a conversation that is already under way alone', async () => {
  const chat = open({ chatId: 'keeper', begun: null })
  chat.greet('keeper')
  await chat.turnTo({ begun: true })
  expect(start).not.toHaveBeenCalled()
  expect(chat.arriving()).toBe(false)
})

it('asks once, however often the chat is read meanwhile', async () => {
  start.mockReturnValue(new Promise(() => {}))
  const chat = open({ chatId: 'keeper', begun: false })
  chat.greet('keeper')
  for (let read = 0; read < 3; read += 1) await chat.turnTo({ begun: false, start: () => start() })
  // While it is on its way there is nothing else to start with.
  await chat.turnTo({ start: null })
  expect(start).toHaveBeenCalledOnce()
  expect(chat.arriving()).toBe(true)
})

it('gives the ordinary ways to begin back when they cannot', async () => {
  start.mockRejectedValue(new Error('No connection.'))
  const chat = open({ chatId: 'keeper', begun: false })
  chat.greet('keeper')
  await chat.turnTo({})
  expect(fault).toHaveBeenCalledExactlyOnceWith('Starting conversation', 'No connection.')
  expect(chat.arriving()).toBe(false)
})

it('does nothing without access to a partner that can speak', async () => {
  const chat = open({ chatId: 'keeper', begun: false, start: null })
  chat.greet('keeper')
  await chat.turnTo({})
  expect(chat.arriving()).toBe(false)
  // Getting access later is not a second arrival.
  await chat.turnTo({ start })
  expect(start).not.toHaveBeenCalled()
})

it('waits for access as long as the two of them stand there, and then speaks', async () => {
  const chat = open({ chatId: 'keeper', begun: false, start: null, waits: true })
  chat.greet('keeper')
  await chat.turnTo({})
  expect(chat.arriving()).toBe(true)
  await chat.turnTo({ start })
  expect(start).toHaveBeenCalledOnce()
})

it('is over when the learner walks away before there is any', async () => {
  const chat = open({ chatId: 'keeper', begun: false, start: null, waits: true })
  chat.greet('keeper')
  await chat.turnTo({ waits: false })
  expect(chat.arriving()).toBe(false)
  await chat.turnTo({ start, waits: true })
  expect(start).not.toHaveBeenCalled()
})

it('forgets about it when the learner turns to somebody else first', async () => {
  const chat = open({ chatId: 'keeper', begun: null })
  chat.greet('keeper')
  await chat.turnTo({ chatId: 'gardener', begun: false })
  await chat.turnTo({ chatId: 'keeper', begun: false })
  expect(start).not.toHaveBeenCalled()
})

it('greets again on the next visit', async () => {
  const chat = open({ chatId: 'keeper', begun: false })
  chat.greet('keeper')
  await chat.turnTo({ begun: true })
  await chat.turnTo({ chatId: 'gardener', begun: null })
  chat.greet('gardener')
  await chat.turnTo({ begun: false })
  expect(start).toHaveBeenCalledTimes(2)
})
