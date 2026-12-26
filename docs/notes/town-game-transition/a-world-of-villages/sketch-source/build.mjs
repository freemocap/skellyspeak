// node build.mjs [--plain]: puts the sketch together as ../ring-sketch.html, one page that needs nothing else.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { alias, build, here } from './tools.mjs'
const make = async entry => (await build({ entryPoints: [join(here, entry)], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', minify: !process.argv.includes('--plain'), write: false, loader: { '.txt': 'text' }, logLevel: 'error', alias })).outputFiles[0].text.replaceAll('</script', '<\\/script')
const [main, work] = await Promise.all([make('world/main.ts'), make('world/work.ts')]), globe = readFileSync(join(here, 'world/globe.bin')).toString('base64')
const page = readFileSync(join(here, 'world/page.html'), 'utf8').replace('/*GLOBE*/', () => globe).replace('/*WORK*/', () => work).replace('/*MAIN*/', () => main); writeFileSync(join(here, '../ring-sketch.html'), page); console.log(`${Math.round(page.length / 1024)} KB`)
