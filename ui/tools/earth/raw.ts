/** Reads what others have measured of the world, as they publish it. The files are too large for the repository; they lie
 * in `.local/earth/`, and `node ui/tools/survey-earth.ts --fetch` gets whatever is missing. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'

export const RAW = resolve(import.meta.dirname, '../../../.local/earth')

const NATURAL_EARTH = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
/** 15 arc seconds a step, taken every twelfth: 0.05 degrees. In ten bands from the south pole up. */
const HEIGHTS = 'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.nc'
const COVER = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&SRS=EPSG:4326&WIDTH=3600&HEIGHT=1800&TIME=2023-01-01'
const COLORS = 'https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml'
const QUARTERS = ['-180,0,0,90', '0,0,180,90', '-180,-90,0,0', '0,-90,180,0']
const BANDS = 10

export const LAYERS = ['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_antarctic_ice_shelves_polys', 'ne_10m_lakes', 'ne_10m_rivers_lake_centerlines', 'ne_10m_populated_places_simple', 'ne_10m_geography_regions_polys', 'ne_10m_geography_marine_polys'] as const

export async function fetchRaw(): Promise<void> {
  mkdirSync(RAW, { recursive: true })
  const wanted: [string, string][] = [
    ...LAYERS.map((name): [string, string] => [`${name}.geojson`, `${NATURAL_EARTH}${name}.geojson`]),
    ...Array.from({ length: BANDS }, (_, band): [string, string] => [`etopo-${band}.nc`, `${HEIGHTS}?z%5B${band * 4320 + 6}:12:${band * 4320 + 4319}%5D%5B6:12:86399%5D`]),
    ...QUARTERS.map((box, nth): [string, string] => [`igbp-${nth}.png`, `${COVER}&BBOX=${box}`]),
    ['igbp-colors.xml', COLORS],
  ]
  for (const [name, url] of wanted) {
    if (existsSync(resolve(RAW, name))) continue
    const answer = await fetch(url, { headers: { 'user-agent': 'map builder' } })
    if (!answer.ok) throw new Error(`${name}: ${answer.status} ${answer.statusText}`)
    writeFileSync(resolve(RAW, name), Buffer.from(await answer.arrayBuffer()))
    console.log('fetched', name)
  }
}

export interface Feature { properties: Record<string, string | number | null>; geometry: { type: string; coordinates: unknown } | null }
export const features = (layer: (typeof LAYERS)[number]): Feature[] => (JSON.parse(readFileSync(resolve(RAW, `${layer}.geojson`), 'utf8')) as { features: Feature[] }).features

export type Ring = [number, number][]
/** Every outline of an area, holes among them, or every line of a river. */
export function linesOf({ geometry }: Feature): Ring[] {
  if (!geometry) return []
  const { type, coordinates } = geometry
  switch (type) {
    case 'LineString': return [coordinates as Ring]
    case 'Polygon': case 'MultiLineString': return coordinates as Ring[]
    case 'MultiPolygon': return (coordinates as Ring[][]).flat()
    default: throw new Error(`Nobody expected a ${type}.`)
  }
}

/** 0.05 degrees each way, from the north pole down. */
export const [W, H] = [7200, 3600]

/** Meters above the sea. */
export function heights(): Int16Array {
  const all = new Int16Array(W * H)
  for (let band = 0; band < BANDS; band += 1) {
    const file = readFileSync(resolve(RAW, `etopo-${band}.nc`))
    const { at, rows, columns } = gridIn(file)
    if (rows * BANDS !== H || columns !== W) throw new Error(`etopo-${band}.nc has ${rows} x ${columns} values.`)
    for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
      all[(H - 1 - band * rows - row) * W + column] = Math.round(file.readFloatBE(at + (row * columns + column) * 4))
    }
  }
  return all
}

/** Where the one large grid of a NetCDF file (classic format) begins, and how large it is. */
function gridIn(file: Buffer): { at: number; rows: number; columns: number } {
  if (file.toString('latin1', 0, 3) !== 'CDF' || file[3] !== 1) throw new Error('This is no classic NetCDF file.')
  let at = 8
  const number = () => { at += 4; return file.readInt32BE(at - 4) }
  const name = () => { const size = number(), text = file.toString('utf8', at, at + size); at += Math.ceil(size / 4) * 4; return text }
  const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 }
  const attributes = () => { number(); for (let left = number(); left > 0; left -= 1) { name(); const size = SIZES[number()], bytes = Math.ceil(number() * size / 4) * 4; at += bytes } }
  number()
  const dimensions = Array.from({ length: number() }, () => [name(), number()] as const)
  attributes()
  number()
  for (let left = number(); left > 0; left -= 1) {
    const called = name(), over = Array.from({ length: number() }, number)
    attributes()
    const type = number(); number()
    const begins = number()
    if (called === 'z') { if (type !== 5) throw new Error('Heights are expected as floats.'); return { at: begins, rows: dimensions[over[0]][1], columns: dimensions[over[1]][1] } }
  }
  throw new Error('There are no heights in this file.')
}

/** What grows there, as one of the 17 classes of the IGBP. 0 where nobody knows. */
export function cover(): Uint8Array {
  const classes = new Map([...readFileSync(resolve(RAW, 'igbp-colors.xml'), 'utf8').matchAll(/<ColorMapEntry rgb="(\d+),(\d+),(\d+)" transparent="false" sourceValue="(?:0,)?(\d+)"/g)].map(([, r, g, b, value]) => [Number(r) << 16 | Number(g) << 8 | Number(b), Number(value) % 255]))
  const all = new Uint8Array(W * H)
  QUARTERS.forEach((_, nth) => {
    const { width, height, pixels } = pngOf(readFileSync(resolve(RAW, `igbp-${nth}.png`)))
    const [left, top] = [nth % 2 * width, Math.floor(nth / 2) * height]
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4
      if (pixels[from + 3] > 0) all[(top + y) * W + left + x] = classes.get(pixels[from] << 16 | pixels[from + 1] << 8 | pixels[from + 2]) ?? 0
    }
  })
  return all
}

/** The pixels of a PNG with 8 bits for each of red, green, blue and alpha. */
function pngOf(file: Buffer): { width: number; height: number; pixels: Uint8Array } {
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)]
  if (file[24] !== 8 || file[25] !== 6 || file[28] !== 0) throw new Error('This PNG is of another kind than expected.')
  const parts: Buffer[] = []
  for (let at = 8; at < file.length;) { const size = file.readUInt32BE(at); if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + size)); at += 12 + size }
  const raw = inflateSync(Buffer.concat(parts)), line = width * 4
  const pixels = new Uint8Array(line * height)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)]
    for (let x = 0; x < line; x += 1) {
      const to = y * line + x
      const a = x >= 4 ? pixels[to - 4] : 0, b = y > 0 ? pixels[to - line] : 0, c = x >= 4 && y > 0 ? pixels[to - line - 4] : 0
      let by = 0
      if (filter === 1) by = a
      else if (filter === 2) by = b
      else if (filter === 3) by = a + b >> 1
      else if (filter === 4) { const p = a + b - c, [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]; by = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      pixels[to] = raw[y * (line + 1) + 1 + x] + by
    }
  }
  return { width, height, pixels }
}
