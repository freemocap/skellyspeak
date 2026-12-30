// node build.mjs [own.json out.html]: puts the sketch together as ../try-them.html, one page that needs nothing else. With a file of
// one's own lines (see README.md) it goes where one says, and not into the repository.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../../../../..'), [, , own, out] = process.argv
const { build } = createRequire(process.env.SKETCH_MODULES ?? join(root, 'package.json'))('esbuild')
const { outputFiles } = await build({ entryPoints: [join(here, 'main.ts')], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', charset: 'utf8', minify: !process.env.PLAIN, write: false, logLevel: 'error' })
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(join(root, 'ui/public/fonts', file)).toString('base64')}) format('truetype')}`
const page = readFileSync(join(here, 'page.html'), 'utf8')
  .replace('/*PAPER*/', () => readFileSync(join(here, '../../answering-without-a-microphone/sketch-source/look.css'), 'utf8'))
  .replace('/*LOOK*/', () => readFileSync(join(here, 'look.css'), 'utf8'))
  .replace('/*FONTS*/', () => [font('Plex', 400, 'ibm-plex-sans-400.ttf'), font('Plex', 600, 'ibm-plex-sans-600.ttf'), font('News', 500, 'newsreader-500.ttf')].join('\n'))
  .replace('/*OWN*/', () => own ? `window.OWN=${readFileSync(resolve(own), 'utf8')}` : '')
  .replace('/*MAIN*/', () => outputFiles[0].text.replaceAll('</script', '<\\/script'))
const to = out ? resolve(out) : join(here, '../try-them.html')
writeFileSync(to, page)
console.log(`${Math.round(Buffer.byteLength(page) / 1024)} KB  ${to}`)
