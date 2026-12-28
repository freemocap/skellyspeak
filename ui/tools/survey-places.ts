/** Gives every small place between the cities a real one: where it lies, what it is called, and what there is to see.
 * A sight stands where it really is, with the picture of what it is; everything else is a town that people live in.
 *
 * Reads and writes `content/world/places-by-chance.yaml` and `content/world/place-gazetteer.yaml`. The IDs stay, because
 * saves name them, and whoever has a real name keeps it. Running it again changes nothing.
 *
 * Sources: GeoNames `cities500` (CC BY 4.0), Wikidata (CC0, asked through qlever.dev), and for the last settlements before
 * the ice and the desert, and the rivers, plateaus and dunes beyond them, Natural Earth (public domain; it comes with
 * `node ui/tools/survey-earth.ts --fetch`).
 *
 * Run from the repository root:
 *   node ui/tools/survey-places.ts --fetch    once: gets about 20 MB into .local/places/
 *   node ui/tools/survey-places.ts            writes both files
 *   --first FILE                              a JSON list of IDs that keep their names before all others
 *   --why                                     says why a famous sight is not on the map
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { inflateRawSync } from 'node:zlib'
import { parse } from 'yaml'
import { bytesFromPng, decodeRgbPng } from './earth/png.ts'
import { features, H, heights, linesOf, W, type Feature } from './earth/raw.ts'

const ROOT = resolve(import.meta.dirname, '../..'), RAW = resolve(ROOT, '.local/places')
const CHANCE = resolve(ROOT, 'content/world/places-by-chance.yaml'), NAMES = resolve(ROOT, 'content/world/place-gazetteer.yaml')

/** What there is to see: the picture it gets, what Wikidata calls it, and in how many Wikipedias it has to be. The first
 * that fits is what a sight is. */
const SIGHTS = [
  // Volcano, stratovolcano, shield volcano, central volcano, extinct volcano, caldera.
  ['volcano', 'Q8072 Q169358 Q212057 Q190869 Q1197120 Q159954', 8],
  ['waterfall', 'Q34038', 5],
  // Cave, pit cave. Hot spring, geyser.
  ['cave', 'Q35509 Q1435994', 4], ['spring', 'Q177380 Q83471', 3],
  // Natural arch, rock formation, inselberg.
  ['arch', 'Q954501 Q631305 Q1139493', 4], ['canyon', 'Q150784', 4],
  ['oasis', 'Q43742', 4], ['lighthouse', 'Q39715', 4],
  // Castle, fortress, fort. Monastery, abbey.
  ['castle', 'Q23413 Q57831 Q1785071', 9], ['pyramid', 'Q12516 Q1456099', 5], ['abbey', 'Q44613 Q160742', 9],
  // Temple, Buddhist and Hindu temple, pagoda, stupa, Shinto shrine.
  ['shrine', 'Q44539 Q5393308 Q842402 Q199451 Q180987 Q845945', 7], ['mosque', 'Q32815', 9],
  // Stone circle, megalithic site, ruins, ancient city, archaeological site.
  ['stones', 'Q1935728 Q53336805', 4], ['ruins', 'Q839954 Q109607 Q15661340', 9],
  ['observatory', 'Q62832 Q1254933', 7], ['glacier', 'Q35666', 6], ['dunes', 'Q8514 Q25391', 4],
  // Salt pan. Reef, coral reef. Lake, crater lake, salt lake. Island, atoll. Mountain, mountain range.
  ['salt', 'Q935277', 3], ['turtle', 'Q184358 Q11292', 4], ['lake', 'Q23397 Q204324 Q188025', 14], ['island', 'Q23442 Q42523', 22], ['mountain', 'Q8502 Q46831', 14],
  // National park, nature reserve, biosphere reserve.
  ['park', 'Q46169 Q179049 Q158454', 6],
] as const
type Kind = (typeof SIGHTS)[number][0]
/** The same by the words that Wikidata uses, for sights that already have a name here and are in none of the classes above. */
const WORDS: readonly (readonly [RegExp, Kind])[] = [
  [/volcan|caldera|crater/, 'volcano'], [/waterfall/, 'waterfall'], [/cave/, 'cave'], [/spring|geyser/, 'spring'], [/canyon|gorge|valley/, 'canyon'], [/lake|lagoon|reservoir/, 'lake'], [/glacier/, 'glacier'], [/lighthouse/, 'lighthouse'],
  [/castle|fort/, 'castle'], [/archaeolog|ruin|necropolis|ancient|former|historic|petroglyph/, 'ruins'], [/church|monastery|mission/, 'abbey'], [/island/, 'island'], [/mountain|summit|hill|ridge|massif|rock/, 'mountain'], [/desert|dune/, 'dunes'],
  [/park|reserve|protected|monument|forest|garden|natur/, 'park'],
]

interface At { lat: number; lon: number }
interface Sight extends At { title: string; links: number; kind: Kind }
interface Found extends At { title: string; links: number; words?: string }
interface Town extends At { name: string; people: number }
interface Place extends At { id: string; land: string; icon: string | null }
interface Text { id: string; name: string; people?: number; known_for?: string; who?: string; source?: string; wikipedia_url?: string }

const OTHERS = resolve(RAW, 'others.json')
/** Mars has volcanoes too, and Titan lakes: what is on another body than the Earth. */
const ELSEWHERE = resolve(RAW, 'elsewhere.json')
const titleAt = (page: string): string => decodeURIComponent(page.split('/wiki/')[1]).replaceAll('_', ' ')
/** The article about a sight that has a name already. */
const titleOf = (text: Text): string | null => text.wikipedia_url && text.source?.includes('wikidata') ? titleAt(text.wikipedia_url) : null

/** Two small places are never closer than this, and none lies in the outskirts of a city (`OUTSKIRTS_KM` in the core). */
const APART = 35.2, OUTSKIRTS = 26.3
/** A sight that is in as many Wikipedias as this is on the map in any case. */
const FAMOUS = 45

const RAD = Math.PI / 180
const km = (a: At, b: At): number => {
  const s = Math.sin((a.lat - b.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lon - b.lon) * RAD / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(s)))
}
const round = (degrees: number) => Math.round(degrees * 100) / 100

/** Things by where they are, a degree a cell. */
class Near<T extends At> {
  private readonly cells = new Map<number, T[]>()
  private key(lat: number, lon: number): number { return Math.floor(lat + 90) * 360 + (((Math.floor(lon) + 180) % 360) + 360) % 360 }
  constructor(all: Iterable<T> = []) { for (const one of all) this.add(one) }
  add(one: T): void { const key = this.key(one.lat, one.lon), cell = this.cells.get(key); if (cell) cell.push(one); else this.cells.set(key, [one]) }
  within({ lat, lon }: At, reach: number): { one: T; far: number }[] {
    const up = Math.ceil(reach / 111), wide = Math.min(180, Math.ceil(reach / Math.max(4, 111 * Math.cos(Math.min(89, Math.abs(lat) + up) * RAD)))), found = []
    for (let y = Math.max(-90, Math.floor(lat) - up); y <= Math.min(89, Math.floor(lat) + up); y += 1) for (let x = -wide; x <= Math.min(wide, 359 - wide); x += 1) for (const one of this.cells.get(this.key(y, lon + x)) ?? []) { const far = km({ lat, lon }, one); if (far <= reach) found.push({ one, far }) }
    return found
  }
}

async function fetchRaw(): Promise<void> {
  mkdirSync(resolve(RAW, 'sights'), { recursive: true })
  const get = async (url: string, accept = '*/*') => {
    const answer = await fetch(url, { headers: { 'user-agent': 'map builder', accept } })
    if (!answer.ok) throw new Error(`${url.slice(0, 80)}: ${answer.status} ${answer.statusText}`)
    return Buffer.from(await answer.arrayBuffer())
  }
  if (!existsSync(resolve(RAW, 'cities500.zip'))) writeFileSync(resolve(RAW, 'cities500.zip'), await get('https://download.geonames.org/export/dump/cities500.zip'))
  const ask = async (question: string) => {
    const query = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX schema: <http://schema.org/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> ${question}`
    const answer = JSON.parse((await get(`https://qlever.dev/api/wikidata?query=${encodeURIComponent(query)}`, 'application/sparql-results+json')).toString()) as { results: { bindings: Partial<Record<'coord' | 'links' | 'words', { value: string }>> & { article: { value: string } }[] } }
    const all = new Map<string, Found>()
    for (const { coord, links, article, words } of answer.results.bindings) {
      const point = /point\(([-\d.e]+) ([-\d.e]+)\)/i.exec(coord?.value ?? ''), title = titleAt(article.value)
      if (!all.has(title)) all.set(title, { title, lat: Number(point?.[2]), lon: Number(point?.[1]), links: Number(links?.value), words: words?.value })
    }
    // The service answers a few questions a minute.
    await new Promise(done => setTimeout(done, 15_000))
    return [...all.values()]
  }
  for (const [kind, classes, least] of SIGHTS) {
    const path = resolve(RAW, `sights/${kind}.json`)
    if (existsSync(path)) continue
    writeFileSync(path, JSON.stringify(await ask(`SELECT ?coord ?links ?article WHERE { VALUES ?class { ${classes.split(' ').map(one => `wd:${one}`).join(' ')} } ?item wdt:P31 ?class ; wdt:P625 ?coord ; wikibase:sitelinks ?links . FILTER(?links >= ${least}) ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }`)))
    console.log('fetched', kind)
  }
  if (!existsSync(ELSEWHERE)) {
    writeFileSync(ELSEWHERE, JSON.stringify((await ask('SELECT ?article WHERE { ?item wdt:P376 ?body . FILTER(?body != wd:Q2) ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }')).map(({ title }) => title)))
    console.log('fetched what is not on Earth')
  }
  if (!existsSync(OTHERS)) {
    const has = readSights(), pages = (parse(readFileSync(NAMES, 'utf8')) as { places: Text[] }).places.flatMap(text => { const title = titleOf(text); return title && !has.has(title) ? [text.wikipedia_url!] : [] }), found: Found[] = []
    for (let from = 0; from < pages.length; from += 80) found.push(...await ask(`SELECT ?article ?coord ?links (GROUP_CONCAT(?label; separator=" ") AS ?words) WHERE { VALUES ?article { ${pages.slice(from, from + 80).map(page => `<${page}>`).join(' ')} } ?article schema:about ?item . ?item wdt:P31 ?class ; wdt:P625 ?coord ; wikibase:sitelinks ?links . ?class rdfs:label ?label . FILTER(LANG(?label) = "en") } GROUP BY ?article ?coord ?links`))
    writeFileSync(OTHERS, JSON.stringify(found))
    console.log('fetched', found.length, 'more')
  }
}

/** Every place with more than 500 people, and the small ones that a map of the world shows because nothing else is there.
 * The archive has one file in it. */
function readTowns(): Town[] {
  const zip = readFileSync(resolve(RAW, 'cities500.zip'))
  const from = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28), end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), size = zip.readUInt32LE(zip.readUInt32LE(end + 16) + 20)
  const towns = inflateRawSync(zip.subarray(from, from + size)).toString('utf8').split('\n').flatMap((line): Town[] => {
    const row = line.split('\t')
    // Quarters of a city and places that nobody lives in any more are no towns.
    return row.length < 15 || ['PPLX', 'PPLQ', 'PPLH', 'PPLW', 'PPLCH'].includes(row[7]) ? [] : [{ name: row[1], lat: Number(row[4]), lon: Number(row[5]), people: Number(row[14]) || 0 }]
  })
  const near = new Near(towns)
  const last = features('ne_10m_populated_places_simple').flatMap(({ properties: { name, latitude, longitude, pop_max: people, featurecla } }): Town[] => featurecla === 'Scientific station' ? [] : [{ name: String(name), lat: Number(latitude), lon: Number(longitude), people: Number(people) }])
  return [...towns, ...last.filter(one => !near.within(one, 40).some(({ one: { name } }) => name === one.name))]
}

function readSights(): Map<string, Sight> {
  const all = new Map<string, Sight>(), elsewhere = new Set(JSON.parse(readFileSync(ELSEWHERE, 'utf8')) as string[])
  for (const [kind] of SIGHTS) for (const one of JSON.parse(readFileSync(resolve(RAW, `sights/${kind}.json`), 'utf8')) as Omit<Sight, 'kind'>[]) if (!all.has(one.title) && !elsewhere.has(one.title)) all.set(one.title, { title: one.title, lat: one.lat, lon: one.lon, links: one.links, kind })
  if (existsSync(OTHERS)) for (const { words = '', ...one } of JSON.parse(readFileSync(OTHERS, 'utf8')) as Found[]) { const kind = WORDS.find(([word]) => word.test(words.toLowerCase()))?.[1]; if (kind && !all.has(one.title)) all.set(one.title, { ...one, kind }) }
  for (const one of all.values()) if (/stonehenge|avebury|stone circle|standing stones|menhir|dolmen|carnac stones|\bstones of/i.test(one.title)) one.kind = 'stones'
  return all
}

const nameOf = ({ properties }: Feature) => String(properties.name_en ?? properties.NAME_EN ?? properties.name ?? properties.NAME ?? '')
/** The points of an area, half a degree apart. */
function* pointsIn(area: Feature): Generator<At> {
  const rings = linesOf(area), every = rings.flat()
  const [west, east, south, north] = [Math.min(...every.map(([x]) => x)), Math.max(...every.map(([x]) => x)), Math.min(...every.map(([, y]) => y)), Math.max(...every.map(([, y]) => y))]
  const inside = (x: number, y: number) => rings.reduce((odd, ring) => ring.reduce((within, [x1, y1], nth) => { const [x2, y2] = ring[(nth || ring.length) - 1]; return y1 > y !== y2 > y && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1 ? !within : within }, odd), false)
  for (let lat = Math.ceil(south * 2) / 2; lat <= north; lat += 0.5) for (let lon = Math.ceil(west * 2) / 2; lon <= east; lon += 0.5) if (inside(lon, lat)) yield { lat, lon }
}

/** Rivers, lakes and whole stretches of land with a name. */
interface Wild extends At { name: string; icon: string; what: 'river' | 'lake' | 'land' | 'sea' }
function readWilds(): Wild[] {
  const all: Wild[] = []
  for (const river of features('ne_10m_rivers_lake_centerlines')) { const own = nameOf(river), name = /river|r[ií]o\b|creek|delta|wadi|oued/i.test(own) || !own ? own : `${own} River`; if (name) for (const line of linesOf(river)) for (const [lon, lat] of line) all.push({ name, lat, lon, icon: 'canoe', what: 'river' }) }
  for (const lake of features('ne_10m_lakes')) { const own = nameOf(lake), name = !own || /lake|lago|lac\b|loch|lough|reservoir|lagoon|laguna|sea\b|see\b|göl|nuur|nor\b|\bhu\b|\bco\b|water|embalse|represa/i.test(own) ? own : `Lake ${own}`; if (name) for (const line of linesOf(lake)) for (const [lon, lat] of line) all.push({ name, lat, lon, icon: 'lake', what: 'lake' }) }
  const DRAWN: Record<string, string> = { Desert: 'dunes', Plateau: 'arch', 'Range/mtn': 'mountain', Plain: 'acacia', Basin: 'basin', Depression: 'basin', Lowland: 'forest', Tundra: 'mountain', Valley: 'canyon', Gorge: 'canyon', Delta: 'canoe', Wetlands: 'lake' }
  for (const land of features('ne_10m_geography_regions_polys')) {
    const icon = DRAWN[String(land.properties.FEATURECLA)], name = nameOf(land)
    if (icon && name) for (const at of pointsIn(land)) all.push({ name, ...at, icon, what: 'land' })
  }
  return all
}

const quoted = (text: string) => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
const slug = (text: string) => text.normalize('NFKD').replace(/[ıøđłŁØĐ]/g, one => ({ ı: 'i', ø: 'o', đ: 'd', ł: 'l', Ł: 'l', Ø: 'o', Đ: 'd' })[one]!).replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** What it is called, without what an encyclopedia adds to tell it from others: "Merapi (volcano)", "Aldan, Russia". */
const called = (title: string) => title.replace(/\s*\([^)]*\)$/, '').replace(/,[^,]+$/, '').split(' / ')[0].trim()

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { fetch: { type: 'boolean' }, first: { type: 'string' }, why: { type: 'boolean' } } })
  if (values.fetch) await fetchRaw()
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
  const { decodeOutlines, isRiver, landIn } = await import('../src/domain/world/outlines')
  const { GH, GW, unpackGlobe } = await import('../src/domain/world/globe-grid')
  const { KINDS } = await import('../src/domain/world/land')
  const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
  const globe = unpackGlobe(decodeRgbPng(readFileSync(resolve(ROOT, 'ui/public/world/land.png'))).rgb)
  const areas = decodeOutlines(bytesFromPng(readFileSync(resolve(ROOT, 'ui/public/world/outlines.png')))).filter(one => !isRiver(one))

  // Land and water, a sheet of ten degrees at a time.
  const SHEET = 10, FINE = 0.03, SIDE = Math.round(SHEET / FINE) + 1, sheets = new Map<string, Float32Array>()
  const landAt = (lat: number, lon: number): number => {
    const east = ((lon + 180) % 360 + 360) % 360 - 180, [y, x] = [Math.floor(lat / SHEET), Math.floor(east / SHEET)], key = `${y},${x}`, west = x * SHEET, north = (y + 1) * SHEET
    let sheet = sheets.get(key)
    if (!sheet) sheets.set(key, sheet = landIn(areas.filter(one => one.north > north - SIDE * FINE && one.south < north), { west, north, across: FINE, down: FINE, width: SIDE, height: SIDE }))
    return sheet[Math.min(SIDE - 1, Math.floor((north - lat) / FINE)) * SIDE + Math.min(SIDE - 1, Math.floor((east - west) / FINE))]
  }
  /** The place itself, or the nearest dry land that is not farther off than `most` kilometers. `dry` is how much of
   * three kilometers has to be land: little of it on a small island. */
  const ashore = ({ lat, lon }: At, most: number, dry = 0.5): At | null => {
    if (Math.abs(lat) > 84) return null
    if (landAt(lat, lon) >= dry) return { lat: round(lat), lon: round(lon) }
    const wide = FINE / Math.max(0.1, Math.cos(lat * RAD))
    for (let ring = 1; ring * FINE * 111 <= most; ring += 1) for (let turn = 0; turn < ring * 6; turn += 1) {
      const way = turn / (ring * 6) * Math.PI * 2, at = { lat: round(lat + Math.sin(way) * ring * FINE), lon: round(lon + Math.cos(way) * ring * wide) }
      if (landAt(at.lat, at.lon) >= Math.min(0.7, dry * 1.4)) return at
    }
    return null
  }
  /** What grows around it: most of the land up to some 40 km away, the nearest counting most. */
  const growsAt = ({ lat, lon }: At): string => {
    const row = Math.floor((90 - lat) / 180 * GH), column = Math.floor((lon + 180) / 360 * GW), wide = Math.max(1, Math.round(1 / Math.max(0.05, Math.cos(lat * RAD))))
    for (const reach of [2, 9]) {
      const much = new Map<number, number>()
      for (let y = -reach; y <= reach; y += 1) for (let x = -reach * wide; x <= reach * wide; x += 1) {
        const far = Math.hypot(y, x / wide), kind = far <= reach && row + y >= 0 && row + y < GH ? globe.ground[(row + y) * GW + ((column + x) % GW + GW) % GW] : 0
        if (kind) much.set(kind, (much.get(kind) ?? 0) + 1 / (1 + far))
      }
      if (much.size) return KINDS[[...much].sort((a, b) => b[1] - a[1])[0][0] - 1]
    }
    throw new Error(`No land around ${lat}, ${lon}`)
  }

  const cities = (parse(read('content/world/cities.yaml')) as { cities: (At & { id: string; name: string })[] }).cities
  const regions = parse(read('content/world/world-regions.yaml')) as { open_languages: string[]; regions: { id: string; default_language: string; coordinates: At }[] }
  const written = (parse(read('content/world/places.yaml')) as { places: (At & { id: string; name: string })[] }).places
  const inCities = new Set(cities.map(({ id }) => id))
  const chance = (parse(readFileSync(CHANCE, 'utf8')) as { places: Place[] }).places.filter(({ id }) => !inCities.has(id))
  const texts = new Map((parse(readFileSync(NAMES, 'utf8')) as { places: Text[] }).places.map(text => [text.id, text]))
  const sights = readSights(), towns = readTowns()
  const first = new Set(values.first ? JSON.parse(readFileSync(values.first, 'utf8')) as string[] : [])

  // --- Who is there already ---
  const large = new Near<At>([...cities, ...regions.regions.filter(({ default_language }) => regions.open_languages.includes(default_language)).map(({ coordinates }) => coordinates)])
  const small = new Near<At>(written)
  const free = (at: At): boolean => large.within(at, OUTSKIRTS).length === 0 && small.within(at, APART).length === 0

  interface Wanted { place: Place; text: Text | null; at: At; sight: Sight | null; town: Town | null; weight: number }
  const nearTowns = new Near(towns), nearSights = new Near(sights.values())
  const named: Wanted[] = [], waiting: Place[] = []
  for (const place of chance) {
    const text = texts.get(place.id)
    if (!text?.name) { waiting.push(place); continue }
    const title = titleOf(text), sight = title ? sights.get(title) ?? null : null
    const town = title ? null : nearTowns.within(place, 90).filter(({ one }) => one.name === text.name).sort((a, b) => a.far - b.far)[0]?.one ?? null
    named.push({ place, text, at: sight ?? town ?? place, sight, town, weight: (first.has(place.id) ? 1000 : 0) + (sight ? Math.log2(sight.links) * 14 : town ? Math.log10(Math.max(500, town.people)) * 14 : 30) })
  }

  const settled: { place: Place; text: Text | null }[] = [], taken = new Set([...cities, ...written].map(({ name }) => name.toLowerCase()))
  const settle = (place: Place, at: At, icon: string | null, text: Text | null): void => {
    small.add(at)
    if (text) taken.add(text.name.toLowerCase())
    settled.push({ place: { id: place.id, lat: at.lat, lon: at.lon, land: growsAt(at), icon }, text })
  }
  /** Where something lies that is drawn on land: a lake at its shore, a reef at the nearest beach. */
  const shore = ({ kind, lat, lon }: Sight) => kind === 'island' ? isLarge({ lat, lon }) ? null : ashore({ lat, lon }, 6, 0.15) : ashore({ lat, lon }, kind === 'lake' ? 330 : kind === 'turtle' || kind === 'park' ? 60 : 12)
  /** An island whose shore is nowhere in sight is a country to walk through and not a sight. */
  const isLarge = ({ lat, lon }: At) => Array.from({ length: 16 }, (_, turn) => turn / 16 * Math.PI * 2).filter(way => landAt(lat + Math.sin(way) * 0.2, lon + Math.cos(way) * 0.2 / Math.cos(lat * RAD)) >= 0.5).length > 9
  const aboutSight = (id: string, { title }: Sight): Text => ({ id, name: called(title), source: 'wikidata', wikipedia_url: `https://en.wikipedia.org/wiki/${encodeURI(title.replaceAll(' ', '_')).replaceAll('?', '%3F')}` })
  const aboutTown = (id: string, { name, people }: Town): Text => ({ id, name, people: Math.max(1, Math.round(people / 1000)), source: 'geonames' })
  const wilds = new Near(readWilds()), seas = new Near<Wild>(), high = heights()
  for (const sea of features('ne_10m_geography_marine_polys')) { const name = nameOf(sea); if (name) for (const at of pointsIn(sea)) seas.add({ ...at, name, icon: '', what: 'sea' }) }
  /** What a town is known for when nobody has written about it: what lies right beside it. */
  const surroundings = (at: At, id: string): string | undefined => {
    const pick = (ways: readonly string[]) => ways[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % ways.length]
    const about = wilds.within(at, 40).sort((a, b) => a.far - b.far), nearest = (what: Wild['what'], reach: number) => about.find(({ one, far }) => one.what === what && far <= reach)?.one.name
    const the = (name: string) => /^(lake|lac|lago|laguna|loch|lough|lagoa|mount|the)\b|(lake|bay|sound|inlet|harbou?r)$/i.test(name) ? name : `the ${name}`
    const river = nearest('river', 9), lake = nearest('lake', 12)
    if (river) return pick([`${the(river)} at the end of the street`, `boats on ${the(river)}`, `evenings beside ${the(river)}`, `fish from ${the(river)}`])
    if (lake) return pick([`the shore of ${the(lake)}`, `mornings on ${the(lake)}`, `fish from ${the(lake)}`])
    const wide = 0.09 / Math.max(0.1, Math.cos(at.lat * RAD)), wet = Array.from({ length: 12 }, (_, turn) => turn / 12 * Math.PI * 2).some(way => landAt(at.lat + Math.sin(way) * 0.09, at.lon + Math.cos(way) * wide) < 0.4)
    const sea = wet ? seas.within(at, 90).sort((a, b) => a.far - b.far)[0]?.one.name : undefined
    if (sea) return pick([`a harbor on ${the(sea)}`, `boats that come in from ${the(sea)}`, `the wind from ${the(sea)}`])
    const up = high[Math.floor((90 - at.lat) / 180 * H) * W + Math.floor((at.lon + 180) / 360 * W)]
    if (up >= 2500) return pick([`thin air, ${Math.round(up / 100) * 100} meters up`, `clouds that drift through the streets, ${Math.round(up / 100) * 100} meters up`])
    const land = about.filter(({ one }) => one.what === 'land'), range = land.find(({ one }) => one.icon === 'mountain')?.one.name, dry = land.find(({ one }) => one.icon === 'dunes')?.one.name, open = land.find(({ one }) => ['arch', 'acacia', 'basin', 'forest'].includes(one.icon))?.one.name
    if (range) return pick([`${the(range)} right behind the houses`, `paths up into ${the(range)}`, `the view of ${the(range)}`])
    if (dry) return pick([`${the(dry)} right outside the town`, `wells at the edge of ${the(dry)}`])
    return open ? pick([`the wide sky over ${the(open)}`, `the long roads of ${the(open)}`]) : undefined
  }

  const used = new Set(named.flatMap(({ sight }) => sight?.title ?? []))
  const famous = [...sights.values()].filter(({ title, links }) => links >= FAMOUS && !used.has(title))
  const queue = [...named, ...famous.map((sight): Wanted => ({ place: { id: '', lat: sight.lat, lon: sight.lon, land: '', icon: null }, text: null, at: sight, sight, town: null, weight: Math.log2(sight.links) * 14 }))].sort((a, b) => b.weight - a.weight)
  const why = (sight: Sight, there: At | null): string => !there ? 'no land, or too much of it' : large.within(there, OUTSKIRTS).length ? 'in a city' : small.within(there, APART).length ? 'beside something else' : 'the name is taken'
  let renamed = 0, added = 0
  const ids = new Set(chance.map(({ id }) => id))
  for (const { place, text, at, sight, town } of queue) {
    const there = sight ? shore(sight) : ashore(at, 12)
    if (there && free(there) && (text || !taken.has(called(sight!.title).toLowerCase()))) {
      if (text) { settle(place, there, sight ? sight.kind : text.source === 'natural-earth' ? place.icon : null, { ...text, ...(town ? { people: Math.max(1, Math.round(town.people / 1000)) } : {}) }); continue }
      // It takes over a place near by that has no name yet, or is a new one.
      const nearest = waiting.map((one, nth) => ({ nth, far: km(one, there) })).sort((a, b) => a.far - b.far)[0]
      const own = nearest && nearest.far < 250 ? waiting.splice(nearest.nth, 1)[0] : null
      let id = own?.id ?? `sight-${slug(called(sight!.title))}`
      if (!own) { added += 1; while (ids.has(id)) id += '-2'; ids.add(id) }
      settle({ ...place, id }, there, sight!.kind, aboutSight(id, sight!))
    } else if (text) { renamed += 1; waiting.push(place) } else if (values.why) console.log(`${sight!.title} (${sight!.links}): ${why(sight!, there)}`)
  }

  // --- Everybody who has no name yet ---
  let nameless = 0
  for (const place of waiting.sort((a, b) => a.lat - b.lat || a.lon - b.lon)) {
    const sees = place.icon !== null
    const choices = [
      ...nearSights.within(place, 260).filter(({ one }) => !taken.has(called(one.title).toLowerCase())).map(({ one, far }) => ({ sight: one, town: null, score: Math.log2(one.links) * 14 - far * 0.3 + (sees ? 30 : 0) })),
      ...nearTowns.within(place, 150).filter(({ one }) => !taken.has(one.name.toLowerCase())).map(({ one, far }) => ({ sight: null, town: one, score: Math.log10(Math.max(300, one.people)) * 14 - far * 0.4 + (sees ? 0 : 30) })),
    ].sort((a, b) => b.score - a.score)
    let done = false
    for (const { sight, town } of choices) {
      const there = sight ? shore(sight) : ashore(town!, 6)
      if (!there || !free(there)) continue
      settle(place, there, sight ? sight.kind : null, sight ? aboutSight(place.id, sight) : aboutTown(place.id, town!))
      done = true
      break
    }
    if (done) continue
    for (const { one: { name, icon, lat, lon } } of wilds.within(place, 110).sort((a, b) => a.far - b.far)) {
      const there = taken.has(name.toLowerCase()) ? null : ashore({ lat, lon }, 9)
      if (!there || !free(there)) continue
      settle(place, there, icon === 'basin' ? growsAt(there) === 'desert' ? 'dunes' : 'forest' : icon, { id: place.id, name, source: 'natural-earth' })
      done = true
      break
    }
    if (done) continue
    // Out in the ice or the desert there is nothing with a name. It stays where it is, or goes as far as it has to.
    nameless += 1
    let there: At | null = null
    for (let ring = 0; ring < 14 && !there; ring += 1) for (let turn = 0; turn < Math.max(1, ring * 8) && !there; turn += 1) {
      const way = turn / Math.max(1, ring * 8) * Math.PI * 2, at = ashore({ lat: place.lat + Math.sin(way) * ring * 0.2, lon: place.lon + Math.cos(way) * ring * 0.2 / Math.max(0.1, Math.cos(place.lat * RAD)) }, 1)
      if (at && free(at)) there = at
    }
    if (!there) throw new Error(`No room for ${place.id}`)
    settle(place, there, null, null)
  }

  const order = new Map(chance.map(({ id }, nth) => [id, nth]))
  settled.sort((a, b) => (order.get(a.place.id) ?? 1e9) - (order.get(b.place.id) ?? 1e9) || a.place.id.localeCompare(b.place.id))
  const reliefAt = ({ lat, lon }: At) => globe.relief[Math.floor((90 - lat) / 180 * GH) * GW + Math.floor((lon + 180) / 360 * GW)] / 255
  /** What a park is a picture of: what most of it is. */
  const parkOf = (place: Place) => place.land === 'ice' ? 'glacier' : place.land === 'desert' ? 'dunes' : reliefAt(place) > 0.42 || ['rock', 'snowcap', 'tundra'].includes(place.land) ? 'mountain' : place.land === 'savanna' && (place.lon > -30 || Math.abs(place.lat) < 5) ? 'acacia' : 'forest'
  const rows = settled.map(({ place }) => `  - { id: ${place.id}, lat: ${place.lat}, lon: ${place.lon}, land: ${place.land}, icon: ${place.icon === 'park' ? parkOf(place) : place.icon} }`)
  writeFileSync(CHANCE, `# Towns and sights between the cities, each where it really is. Written by \`node ui/tools/survey-places.ts\`. Keep the IDs: saves name them.\nschema_version: 1\nplaces:\n${rows.join('\n')}\n`)
  const lines = settled.flatMap(({ place, text }) => text ? [{ ...text, known_for: text.known_for ?? (place.icon ? undefined : surroundings(place, place.id)) }] : []).sort((a, b) => a.id < b.id ? -1 : 1).map(text => [`  - id: ${text.id}`, `    name: ${quoted(text.name)}`, ...(text.people ? [`    people: ${text.people}`] : []), ...(['known_for', 'who', 'source', 'wikipedia_url'] as const).flatMap(key => text[key] ? [`    ${key}: ${quoted(text[key])}`] : [])].join('\n'))
  writeFileSync(NAMES, `# yaml-language-server: $schema=../rust-schemas/place-gazetteer.yaml\n# What the towns and sights of places-by-chance.yaml are called and known for. Written by \`node ui/tools/survey-places.ts\`; the descriptions came from\n# tools/world-gazetteer/fetch_places.py + validate_and_export.py. Sources: GeoNames (CC BY 4.0), Wikidata (CC0), Wikipedia (CC BY-SA 4.0); see WORLD_README.md.\nschema_version: 1\nrevision: place-gazetteer-2026-12-26\nplaces:\n${lines.join('\n')}\n`)
  const count = new Map<string, number>()
  for (const { place } of settled) count.set(place.icon ?? 'town', (count.get(place.icon ?? 'town') ?? 0) + 1)
  console.log(`${settled.length} places, ${added} of them new, ${renamed} with another name than before, ${nameless} without any. ${[...count].sort((a, b) => b[1] - a[1]).map(([what, much]) => `${what} ${much}`).join(', ')}`)
}

if (import.meta.main) await main()
