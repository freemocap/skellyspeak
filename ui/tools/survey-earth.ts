/** Writes the Earth that comes with the app, from public measurements:
 *
 * - `ui/public/world/land.png`: what grows where, how mountainous it is, which river runs there, for 2,400 x 1,200 cells
 * - `ui/public/world/outlines.png`: every coast, lake and larger river, half a kilometer exact
 *
 * Sources: Natural Earth 1:10m (public domain), ETOPO 2022 (NOAA), MODIS land cover by the classes of the IGBP (NASA GIBS).
 *
 * Run from the repository root:
 *   node ui/tools/survey-earth.ts --fetch    once: gets about 130 MB into .local/earth/
 *   node ui/tools/survey-earth.ts            writes both files
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { bytesAsPng, encodeRgbPng } from './earth/png.ts'

async function main(): Promise<void> {
  // Node runs TypeScript, but does not know the short names that the app's own modules import each other by.
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
        const named = resolve(dirname(fileURLToPath(context.parentURL)), `${specifier}.ts`)
        if (existsSync(named)) return next(pathToFileURL(named).href, context)
      }
      return next(specifier, context)
    },
  })
  const { fetchRaw } = await import('./earth/raw')
  if (process.argv.includes('--fetch')) await fetchRaw()
  const { drawnWorld } = await import('./earth/shapes')
  const { lieOfTheLand } = await import('./earth/lie')
  const { GH, GW, landCells, offshoreOf, packGlobe, riverCells } = await import('../src/domain/world/globe-grid')
  const { decodeOutlines, encodeOutlines } = await import('../src/domain/world/outlines')

  const written = encodeOutlines(drawnWorld()), outlines = decodeOutlines(written)
  // Cities stand at the edge of the land, and some places on islands that are on no map of this scale. The ground is there all the same.
  const content = (name: string) => readFileSync(resolve(import.meta.dirname, `../../content/world/${name}.yaml`), 'utf8')
  const places = [...content('places').matchAll(/^    lat: ([-\d.]+)\r?\n    lon: ([-\d.]+)/gm), ...content('cities').matchAll(/ lat: ([-\d.]+), lon: ([-\d.]+)/g)].map(([, lat, lon]) => ({ lat: Number(lat), lon: Number(lon) }))
  const land = landCells(outlines, places)
  const { kind, relief } = lieOfTheLand(land)
  const grid = packGlobe({ width: GW, height: GH, ground: kind, relief: relief.map(steps => steps << 2), offshore: offshoreOf(land), river: riverCells(outlines, land) })
  for (const [name, png] of [['land', encodeRgbPng(GW, GH, grid)], ['outlines', bytesAsPng(written, 640)]] as const) {
    const path = resolve(import.meta.dirname, `../public/world/${name}.png`)
    writeFileSync(path, png)
    console.log(`${path}: ${Math.round(png.length / 1024)} KB`)
  }
}

if (import.meta.main) await main()
