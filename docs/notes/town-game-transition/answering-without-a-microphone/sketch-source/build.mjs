// node build.mjs [folder]: puts a sketch together as ../try-it.html, one page that needs nothing else. Without a folder it is this one.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../../../../..'), from = resolve(process.argv[2] ?? here)
// esbuild comes with `npm install`. Where nothing is installed, SKETCH_MODULES names the package.json of a folder where it is.
const { build } = createRequire(process.env.SKETCH_MODULES ?? join(root, 'package.json'))('esbuild')
const { outputFiles } = await build({ entryPoints: [join(from, 'main.ts')], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', charset: 'utf8', minify: true, write: false, logLevel: 'error' })
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(join(root, 'ui/public/fonts', file)).toString('base64')}) format('truetype')}`
const page = readFileSync(join(from, 'page.html'), 'utf8')
  .replace('/*LOOK*/', () => readFileSync(join(here, 'look.css'), 'utf8'))
  .replace('/*FONTS*/', () => [font('Plex', 400, 'ibm-plex-sans-400.ttf'), font('Plex', 600, 'ibm-plex-sans-600.ttf'), font('News', 500, 'newsreader-500.ttf')].join('\n'))
  .replace('/*MAIN*/', () => outputFiles[0].text.replaceAll('</script', '<\\/script'))
writeFileSync(join(from, '../try-it.html'), page)
console.log(`${Math.round(Buffer.byteLength(page) / 1024)} KB`)
