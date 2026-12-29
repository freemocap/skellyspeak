// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { inOneLine, TONGUE_NAMES, writeNames } from './tongue-names'

const own = (_code: string, name: string) => ({ name, own: name, supported: false })

it('writes the names of languages where they are spoken, but not under a panel', () => {
  const host = document.createElement('div'), names = writeNames(host, ({ lat, lon }) => ({ x: lon * 20, y: -lat * 20, front: 1 }), 10, own)
  const shown = () => [...host.children].filter(name => !(name as HTMLElement).hidden).map(name => name.textContent)
  names.place([])
  expect(shown()).toHaveLength(10)
  const first = TONGUE_NAMES.find(({ name }) => TONGUE_NAMES.filter(other => other.name === name).length === 1)!
  expect(shown()).toContain(first.name)
  names.place([{ x: first.lon * 20, y: -first.lat * 20, w: 100, h: 60 }])
  expect(shown()).toHaveLength(10)
  expect(shown()).not.toContain(first.name)
  names.hide()
  expect(shown()).toEqual([])
})

it('says in the words of whoever reads it what a language is, and which of them can be learned here', () => {
  let read: Record<string, string> = {}
  const called = (code: string, name: string) => ({ name: read[code] ?? name, own: name, supported: code === 'ar' })
  const host = document.createElement('div'), names = writeNames(host, ({ lat, lon }) => ({ x: lon * 20, y: -lat * 20, front: 1 }), 400, called)
  names.place([])
  const arabic = TONGUE_NAMES.find(({ code }) => code === 'ar')!
  const label = () => [...host.children].find(name => name.textContent!.includes(arabic.name))!
  expect(label().textContent).toBe(arabic.name)
  expect(label().hasAttribute('data-supported')).toBe(true)
  // The names in other languages are read a moment later.
  read = { ar: 'Arabic' }
  names.place([])
  expect([label().firstChild!.textContent, label().querySelector('small')!.textContent]).toEqual(['Arabic', arabic.name])
  expect([...host.children].filter(name => name.hasAttribute('data-supported')).every(name => name.textContent!.startsWith('Arabic'))).toBe(true)
  expect(inOneLine(called('ar', arabic.name))).toBe(`★ Arabic ${arabic.name}`)
  expect(inOneLine(called('eu', 'Euskara'))).toBe('Euskara')
})

it('leaves out every language that has no name to be written', () => {
  const host = document.createElement('div'), names = writeNames(host, ({ lat, lon }) => ({ x: lon * 20, y: -lat * 20, front: 1 }), 400, (code, name) => code === 'ar' || code === 'es' ? own(code, name) : null)
  names.place([])
  expect(new Set([...host.children].map(name => name.textContent))).toEqual(new Set(TONGUE_NAMES.filter(({ code }) => code === 'ar' || code === 'es').map(({ name }) => name)))
})

it('keeps every name on a flat sheet, whole', () => {
  const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80), high = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
  const host = document.createElement('div'), sheet = { width: 360, height: 180 }
  const names = writeNames(host, ({ lat, lon }) => ({ x: lon + 180, y: 90 - lat, front: 1 }), 400, own)
  const at = () => [...host.children].filter(name => !(name as HTMLElement).hidden).map(name => /translate\((-?\d+)px, ?(-?\d+)px\)/.exec((name as HTMLElement).style.transform)!.slice(1).map(Number))
  names.place([])
  expect(at().some(([x, y]) => x < 40 || x > 320 || y < 10 || y > 170)).toBe(true)
  names.place([], sheet)
  expect(at().length).toBeGreaterThan(5)
  for (const [x, y] of at()) expect(x >= 40 && x <= 320 && y >= 10 && y <= 170, `${x}, ${y}`).toBe(true)
  wide.mockRestore(); high.mockRestore()
})
