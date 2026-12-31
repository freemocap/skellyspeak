/** Minimal runtime guards for Safari 15.0–15.3 (macOS 12.0–12.2 Monterey and
 *  iOS 15.0–15.3) where APIs introduced in Safari 15.4 are not yet present.
 *  Each guard is a no-op when the host WebView already provides the method. */

export interface CompatHost {
  Object?: typeof Object
  Array?: typeof Array
  String?: typeof String
  AbortSignal?: typeof AbortSignal
  DOMException?: typeof DOMException
  HTMLDialogElement?: typeof HTMLDialogElement
  crypto?: Partial<Crypto>
  structuredClone?: typeof structuredClone
}

function defineIfMissing(target: object, key: PropertyKey, value: unknown): void {
  if (typeof (target as Record<PropertyKey, unknown>)[key] === 'function') return
  Object.defineProperty(target, key, { value, configurable: true, writable: true })
}

function atMethod<T>(this: ArrayLike<T>, index: number): T | undefined {
  const len = this.length >>> 0
  let n = Math.trunc(Number(index))
  if (Number.isNaN(n)) n = 0
  if (n < 0) n += len
  if (n < 0 || n >= len) return undefined
  return this[n]
}

function fallbackRandomUUID(cryptoObj: Partial<Crypto>): `${string}-${string}-${string}-${string}-${string}` {
  const bytes = new Uint8Array(16)
  if (typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function fallbackStructuredClone<T>(value: T, seen = new WeakMap<object, unknown>()): T {
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return seen.get(value) as T
  if (value instanceof Date) return new Date(value.getTime()) as T
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as T
  if (value instanceof ArrayBuffer) return value.slice(0) as T
  if (ArrayBuffer.isView(value)) {
    const Ctor = value.constructor as new (buffer: ArrayBufferLike, byteOffset?: number, length?: number) => ArrayBufferView
    return new Ctor(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)) as T
  }
  if (Array.isArray(value)) {
    const copy: unknown[] = []
    seen.set(value, copy)
    for (let i = 0; i < value.length; i++) copy[i] = fallbackStructuredClone(value[i], seen)
    return copy as T
  }
  if (value instanceof Map) {
    const copy = new Map()
    seen.set(value, copy)
    value.forEach((v, k) => copy.set(fallbackStructuredClone(k, seen), fallbackStructuredClone(v, seen)))
    return copy as T
  }
  if (value instanceof Set) {
    const copy = new Set()
    seen.set(value, copy)
    value.forEach(v => copy.add(fallbackStructuredClone(v, seen)))
    return copy as T
  }
  const copy: Record<string, unknown> = {}
  seen.set(value, copy)
  for (const key of Object.keys(value)) {
    copy[key] = fallbackStructuredClone((value as Record<string, unknown>)[key], seen)
  }
  return copy as T
}

export function installSafari15Compat(host: CompatHost = globalThis as unknown as CompatHost): void {
  const Obj = host.Object
  if (Obj) {
    defineIfMissing(Obj, 'hasOwn', (target: object, key: PropertyKey) =>
      Object.prototype.hasOwnProperty.call(Object(target), key))
  }

  if (host.Array?.prototype) defineIfMissing(host.Array.prototype, 'at', atMethod)
  if (host.String?.prototype) defineIfMissing(host.String.prototype, 'at', atMethod)

  if (host.AbortSignal?.prototype) {
    defineIfMissing(host.AbortSignal.prototype, 'throwIfAborted', function throwIfAborted(this: AbortSignal) {
      if (!this.aborted) return
      if ('reason' in this && this.reason !== undefined) throw this.reason
      const DOMEx = host.DOMException
      if (typeof DOMEx === 'function') {
        try { throw new DOMEx('The operation was aborted.', 'AbortError') } catch (error) {
          if (error instanceof DOMEx) throw error
        }
      }
      const error = new Error('The operation was aborted.')
      error.name = 'AbortError'
      throw error
    })
  }

  if (host.crypto && typeof host.crypto.randomUUID !== 'function') {
    defineIfMissing(host.crypto, 'randomUUID', () => fallbackRandomUUID(host.crypto!))
  }

  if (typeof host.structuredClone !== 'function') {
    defineIfMissing(host, 'structuredClone', <T>(value: T) => fallbackStructuredClone(value))
  }

  const DialogProto = host.HTMLDialogElement?.prototype
  if (DialogProto) {
    defineIfMissing(DialogProto, 'showModal', function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    })
    defineIfMissing(DialogProto, 'close', function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
      if (typeof Event === 'function') this.dispatchEvent(new Event('close'))
    })
  }
}

installSafari15Compat()
