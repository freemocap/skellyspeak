/** Writes `ui/src/domain/world/tongues.json` from `content/world/tongues.yaml`: where languages are spoken.
 *
 *   node ui/tools/survey-tongues.ts   (from anywhere)
 *
 * The file in `content/` is the source. Reading it takes a phone several hundred times as long as this one, and the app
 * would have to bring a whole library for it. A test says so when the two are not the same any more. */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

interface Raw { id: string; code: string; name: string; own: string; from: { lat: number; lon: number; reach: number; strength?: number }[] }
/** Each center of a language as four numbers: latitude, longitude, how far it reaches in kilometers, and how strongly. */
export interface PackedTongue { id: string; code: string; name: string; own: string; from: [number, number, number, number][] }

export const packTongues = (source: string): PackedTongue[] => (parse(source) as { tongues: Raw[] }).tongues
  .map(({ id, code, name, own, from }) => ({ id, code, name, own, from: from.map(({ lat, lon, reach, strength = 1 }) => [lat, lon, reach, strength]) }))

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const tongues = packTongues(readFileSync(resolve(root, 'content/world/tongues.yaml'), 'utf8'))
  writeFileSync(resolve(root, 'ui/src/domain/world/tongues.json'), `[\n${tongues.map(one => JSON.stringify(one)).join(',\n')}\n]\n`)
  console.log(`${tongues.length} languages`)
}
