import { expect, it, vi } from 'vitest'
import { installNativePlaybackLifecycle } from './playback-lifecycle'
import capabilities from '../../../../native/capabilities/main.json'

const native = vi.hoisted(() => ({ focus: vi.fn(), listen: vi.fn(), focused: vi.fn(async () => false) }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({
  onFocusChanged: native.focus, listen: native.listen, isFocused: native.focused,
}) }))

it('connects native focus and mobile suspension events and removes all listeners', async () => {
  const unlisten = vi.fn()
  native.focus.mockResolvedValue(unlisten)
  native.listen.mockResolvedValue(unlisten)
  const lifecycle = { focus: vi.fn(), close: vi.fn(), suspend: vi.fn(), resume: vi.fn(), dispose: vi.fn() }
  const dispose = await installNativePlaybackLifecycle(lifecycle)
  const event = (name: string) => native.listen.mock.calls.find(([wired]) => wired === name)![1]
  native.focus.mock.calls[0][0]({ payload: false })
  event('tauri://suspended')()
  event('tauri://resumed')()
  expect(lifecycle.focus).toHaveBeenCalledWith(false)
  expect(lifecycle.suspend).toHaveBeenCalledOnce()
  expect(lifecycle.resume).toHaveBeenCalledOnce()
  dispose()
  expect(unlisten).toHaveBeenCalledTimes(3)
  expect(lifecycle.dispose).toHaveBeenCalledOnce()
})

it('takes a window that had the focus before anybody listened for one that has it', async () => {
  native.focus.mockResolvedValue(vi.fn())
  native.listen.mockResolvedValue(vi.fn())
  const install = async () => { const focus = vi.fn(); await installNativePlaybackLifecycle({ focus, close: vi.fn(), suspend: vi.fn(), resume: vi.fn(), dispose: vi.fn() }); return focus }
  native.focused.mockResolvedValueOnce(true)
  expect(await install()).toHaveBeenCalledExactlyOnceWith(true)
  // Behind another window it stays as quiet as it was.
  expect(await install()).not.toHaveBeenCalled()
  // What the window has told since then is newer than the answer.
  native.focused.mockImplementationOnce(async () => { native.focus.mock.lastCall![0]({ payload: false }); return true })
  expect(await install()).toHaveBeenCalledExactlyOnceWith(false)
})

/// While the page listens for a close request, Tauri holds the close and waits for
/// the page to destroy the window, so the window cannot be closed.
it('never listens for a window close request', async () => {
  native.focus.mockResolvedValue(vi.fn())
  native.listen.mockResolvedValue(vi.fn())
  native.listen.mockClear()
  await installNativePlaybackLifecycle({ focus: vi.fn(), close: vi.fn(), suspend: vi.fn(), resume: vi.fn(), dispose: vi.fn() })
  expect(native.listen.mock.calls.map(([name]) => name)).not.toContain('tauri://close-requested')
})

it('limits external navigation to the addresses of the project and what they are explained with', () => {
  expect(capabilities.windows).toEqual(['main', 'ai'])
  expect(capabilities.permissions).toHaveLength(2)
  expect(capabilities.permissions[0]).toBe('core:default')
  // Which ones those are is checked beside them, in `domain/links.test.ts`.
  expect(capabilities.permissions[1]).toMatchObject({ identifier: 'opener:allow-open-url' })
})
