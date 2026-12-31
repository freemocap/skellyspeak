import { describe, expect, it } from 'vitest'
import { installSafari15Compat, type CompatHost } from './safari15'

describe('Safari 15.0–15.3 compatibility shims', () => {
  it('installs missing Safari 15.4 APIs on an isolated host without touching native ones', () => {
    const FakeObject = {} as unknown as typeof Object
    const FakeArray = { prototype: {} } as unknown as typeof Array
    const FakeString = { prototype: {} } as unknown as typeof String
    const FakeAbortSignal = { prototype: {} } as unknown as typeof AbortSignal
    const attrs = new Map<string, string>()
    const events: string[] = []
    const FakeDialog = { prototype: {} } as unknown as typeof HTMLDialogElement
    const fakeCrypto: Partial<Crypto> = {
      getRandomValues<T extends ArrayBufferView | null>(array: T): T {
        if (array instanceof Uint8Array) {
          for (let i = 0; i < array.length; i++) array[i] = i * 17
        }
        return array
      },
    }

    const host: CompatHost = {
      Object: FakeObject,
      Array: FakeArray,
      String: FakeString,
      AbortSignal: FakeAbortSignal,
      HTMLDialogElement: FakeDialog,
      crypto: fakeCrypto,
    }

    installSafari15Compat(host)

    expect(FakeObject.hasOwn({ a: 1 }, 'a')).toBe(true)
    expect(FakeObject.hasOwn(Object.create({ a: 1 }), 'a')).toBe(false)

    expect(FakeArray.prototype.at.call(['x', 'y', 'z'], -1)).toBe('z')
    expect(FakeArray.prototype.at.call(['x', 'y', 'z'], 5)).toBeUndefined()
    expect(FakeString.prototype.at.call('abc', -2)).toBe('b')

    expect(() => FakeAbortSignal.prototype.throwIfAborted.call({ aborted: false } as AbortSignal)).not.toThrow()
    expect(() => FakeAbortSignal.prototype.throwIfAborted.call({ aborted: true, reason: 'stopped' } as AbortSignal)).toThrow('stopped')
    expect(() => FakeAbortSignal.prototype.throwIfAborted.call({ aborted: true } as AbortSignal)).toThrow(/aborted/i)

    const uuid = fakeCrypto.randomUUID!()
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)

    const original = { list: [1, { nested: 'ok' }], when: new Date('2026-01-01T00:00:00Z'), set: new Set(['a']) }
    const cloned = host.structuredClone!(original)
    expect(cloned).toEqual(original)
    expect(cloned).not.toBe(original)
    expect(cloned.list[1]).not.toBe(original.list[1])

    const fakeElement = {
      setAttribute: (name: string, value: string) => attrs.set(name, value),
      removeAttribute: (name: string) => attrs.delete(name),
      dispatchEvent: (event: Event) => { events.push(event.type); return true },
    }
    FakeDialog.prototype.showModal.call(fakeElement as unknown as HTMLDialogElement)
    expect(attrs.has('open')).toBe(true)
    FakeDialog.prototype.close.call(fakeElement as unknown as HTMLDialogElement)
    expect(attrs.has('open')).toBe(false)
    expect(events).toEqual(['close'])
  })
})
