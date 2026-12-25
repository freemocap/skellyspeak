import { expect, it, vi } from 'vitest'
import { build } from 'vite'
import { css, cssTarget } from '../../vite.config'

// Each of these runs the real build, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const SHEET = 'virtual.css'
/** What the production build makes of a stylesheet. */
async function built(source: string): Promise<string> {
  const result = await build({
    configFile: false, logLevel: 'silent', css,
    plugins: [{ name: 'one-sheet', resolveId: id => id === SHEET ? id : null, load: id => id === SHEET ? source : null }],
    build: { write: false, cssTarget, rolldownOptions: { input: SHEET } },
  })
  const { output } = [result].flat()[0] as { output: { type: string; source?: string | Uint8Array }[] }
  return output.map(file => file.type === 'asset' ? String(file.source) : '').join('')
}

it('asks for the direction of a text, never for its language instead', async () => {
  expect(await built('.w:dir(rtl) { line-height: 2 }')).toContain('.w:dir(rtl){line-height:2}')
  expect(await built('.w { margin-inline-start: 1px; inset-inline-end: 2px }')).not.toContain(':lang(')
})

it('leaves each selector of a rule with a weight of its own', async () => {
  const sheet = await built('.a:has(> .b) > .c, .a > .d { color: red }')
  expect(sheet).not.toContain(':is(')
  expect(sheet).toContain('.a>.d')
})

it('spells widths and WebKit names so that the oldest iPhones read them', async () => {
  expect(await built('@media (max-width: 600px) { .a { color: red } }')).toContain('(max-width:600px)')
  expect(await built('.a { user-select: none }')).toContain('-webkit-user-select:none')
})
