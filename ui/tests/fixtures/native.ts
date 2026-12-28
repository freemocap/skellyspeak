import { mockIPC } from '@tauri-apps/api/mocks'
import { noteCommand } from '../../src/platform/ipc/changes'

/// Test fixture only. Answers native calls from an in-memory stand-in. Everything is
/// handed over as a copy, the way it arrives from Rust, so nothing can pass by sharing
/// an object with the stand-in.
///
/// Modules decide whether they run inside the app as they load. A test that needs them
/// to says so first:
/// `vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })`

export interface NativeStandIn {
  /** What each call of this command was given, oldest first. */
  asked: (command: string) => unknown[]
  /** Turn down the next call of this command, or as many of them as asked, `because` of what happens just before. */
  refuse: (command: string, message: string, how?: { code?: string; times?: number; because?: () => void }) => void
  /** Let the next call of this command be carried out, but keep its answer on the way
   * until the returned function is called. */
  hold: (command: string) => () => void
}

export function answerNative(answer: (command: string, args: unknown) => unknown): NativeStandIn {
  // This is another workspace than the one before it, and nothing that was read there is true here.
  noteCommand('open_workspace')()
  const asked: { command: string; args: unknown }[] = []
  const refusals = new Map<string, { message: string; code: string; times: number; because?: () => void }>()
  const gates = new Map<string, Promise<void>>()
  mockIPC(async (command, args) => {
    asked.push({ command, args })
    if (command === 'record_frontend_diagnostic') return null
    const refusal = refusals.get(command)
    if (refusal) {
      if (--refusal.times === 0) refusals.delete(command)
      refusal.because?.()
      throw { code: refusal.code, message: refusal.message, retryable: false }
    }
    const gate = gates.get(command)
    gates.delete(command)
    const result = await answer(command, args)
    if (result === undefined) throw { code: 'internal', message: `Nothing here answers ${command}.`, retryable: false }
    const copy = structuredClone(result)
    await gate
    return copy
  }, { shouldMockEvents: true })
  return {
    asked: command => asked.filter(call => call.command === command).map(call => call.args),
    refuse: (command, message, { code = 'validation', times = 1, because } = {}) => { refusals.set(command, { message, code, times, because }) },
    hold: command => {
      let release = () => {}
      gates.set(command, new Promise<void>(done => { release = done }))
      return () => release()
    },
  }
}
