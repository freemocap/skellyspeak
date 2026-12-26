/** Generates `ui/public/world/land.png` and `content/world/places-by-chance.yaml`
 * from `content/world/places.yaml` and the shared land model.
 *
 * Run from the repository root:
 *   node ui/tools/survey-globe.ts
 *   node ui/tools/survey-globe.ts --check
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'
import { parse as parseYaml } from 'yaml'
import type { Globe } from '../src/domain/world/globe-grid'
import type { At } from '../src/domain/world/land'
import type { ChancePlace } from '../src/domain/world/settle'

export interface WrittenPlace extends At {
  id: string
  name: string
  kind: 'village' | 'sight'
  known_for: string
  icon: string | null
  landing?: boolean
  who?: string
  gives?: string
  tale?: string
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const len = Buffer.alloc(4)
  const crc = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  crc.writeUInt32BE(crc32(typeAndData), 0)
  return Buffer.concat([len, typeAndData, crc])
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Encodes a raw 8-bit RGB buffer (3 bytes per pixel) into a deterministic lossless PNG. */
export function encodeRgbPng(width: number, height: number, rgb: Uint8Array): Buffer {
  const stride = width * 3
  if (rgb.length !== stride * height) {
    throw new Error(`Expected ${stride * height} RGB bytes, got ${rgb.length}.`)
  }
  const raw = Buffer.alloc((stride + 1) * height)
  const cand0 = new Uint8Array(stride)
  const cand1 = new Uint8Array(stride)
  const cand2 = new Uint8Array(stride)

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * stride
    const prevOff = (y - 1) * stride
    let s0 = 0
    let s1 = 0
    let s2 = 0
    for (let x = 0; x < stride; x += 1) {
      const cur = rgb[rowOff + x]
      const left = x >= 3 ? rgb[rowOff + x - 3] : 0
      const up = y > 0 ? rgb[prevOff + x] : 0
      const d0 = cur
      const d1 = (cur - left) & 255
      const d2 = (cur - up) & 255
      cand0[x] = d0
      cand1[x] = d1
      cand2[x] = d2
      s0 += d0 < 128 ? d0 : 256 - d0
      s1 += d1 < 128 ? d1 : 256 - d1
      s2 += d2 < 128 ? d2 : 256 - d2
    }
    const outOff = y * (stride + 1)
    if (s1 <= s0 && s1 <= s2) {
      raw[outOff] = 1
      raw.set(cand1, outOff + 1)
    } else if (s2 <= s0) {
      raw[outOff] = 2
      raw.set(cand2, outOff + 1)
    } else {
      raw[outOff] = 0
      raw.set(cand0, outOff + 1)
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolor RGB
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/** Decodes an 8-bit RGB PNG back to its raw RGB bytes. */
export function decodeRgbPng(png: Uint8Array): { width: number; height: number; rgb: Uint8Array } {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength)
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Not a valid PNG signature.')
  }
  let width = 0
  let height = 0
  const idatParts: Buffer[] = []
  let offset = 8
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    const expectedCrc = buf.readUInt32BE(offset + 8 + length)
    const actualCrc = crc32(buf.subarray(offset + 4, offset + 8 + length))
    if (expectedCrc !== actualCrc) throw new Error(`PNG CRC mismatch in ${type} chunk.`)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (data[8] !== 8 || data[9] !== 2) {
        throw new Error(`Expected 8-bit RGB PNG, got depth=${data[8]} colorType=${data[9]}.`)
      }
    } else if (type === 'IDAT') {
      idatParts.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }

  const raw = inflateSync(Buffer.concat(idatParts))
  const stride = width * 3
  const rgb = new Uint8Array(stride * height)
  for (let y = 0; y < height; y += 1) {
    const inOff = y * (stride + 1)
    const filter = raw[inOff]
    const outOff = y * stride
    const prevOff = (y - 1) * stride
    for (let x = 0; x < stride; x += 1) {
      const byte = raw[inOff + 1 + x]
      const a = x >= 3 ? rgb[outOff + x - 3] : 0
      const b = y > 0 ? rgb[prevOff + x] : 0
      const c = x >= 3 && y > 0 ? rgb[prevOff + x - 3] : 0
      let value = byte
      if (filter === 1) value = (byte + a) & 255
      else if (filter === 2) value = (byte + b) & 255
      else if (filter === 3) value = (byte + ((a + b) >> 1)) & 255
      else if (filter === 4) value = (byte + paeth(a, b, c)) & 255
      else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}.`)
      rgb[outOff + x] = value
    }
  }
  return { width, height, rgb }
}

export function loadWrittenPlaces(repoRoot: string): WrittenPlace[] {
  const path = resolve(repoRoot, 'content/world/places.yaml')
  const parsed = parseYaml(readFileSync(path, 'utf8')) as { places: WrittenPlace[] }
  return parsed.places
}

export function formatChancePlacesYaml(places: readonly ChancePlace[]): string {
  const lines = [
    '# Generated by ui/tools/survey-globe.ts. Do not edit by hand.',
    'schema_version: 1',
    'places:',
  ]
  for (const p of places) {
    const icon = p.icon === null ? 'null' : p.icon
    lines.push(`  - { id: ${p.id}, lat: ${p.lat}, lon: ${p.lon}, land: ${p.land}, icon: ${icon} }`)
  }
  return `${lines.join('\n')}\n`
}

export function buildSurveyOutputs(
  places: readonly WrittenPlace[],
  surveyGlobe: (dry?: readonly At[]) => Globe,
  packGlobe: (globe: Globe) => Uint8Array,
  settle: (globe: Globe, taken: readonly At[]) => ChancePlace[],
): { globe: Globe; png: Buffer; chancePlaces: ChancePlace[]; chanceYaml: string } {
  const globe = surveyGlobe(places)
  const packed = packGlobe(globe)
  const png = encodeRgbPng(globe.width, globe.height, packed)
  const chancePlaces = settle(globe, places)
  const chanceYaml = formatChancePlacesYaml(chancePlaces)
  return { globe, png, chancePlaces, chanceYaml }
}

async function main(): Promise<void> {
  // Allow Node 24 native TypeScript execution to resolve extensionless imports in ui/src/.
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
        const baseDir = dirname(fileURLToPath(context.parentURL))
        const tsCandidate = resolve(baseDir, `${specifier}.ts`)
        if (existsSync(tsCandidate)) {
          return nextResolve(pathToFileURL(tsCandidate).href, context)
        }
      }
      return nextResolve(specifier, context)
    },
  })

  const { packGlobe, surveyGlobe, unpackGlobe } = await import('../src/domain/world/globe-grid')
  const { settle } = await import('../src/domain/world/settle')

  const repoRoot = resolve(import.meta.dirname, '../..')
  const check = process.argv.includes('--check')
  const started = performance.now()
  const places = loadWrittenPlaces(repoRoot)
  const { globe, png, chancePlaces, chanceYaml } = buildSurveyOutputs(places, surveyGlobe, packGlobe, settle)

  // Verify round-trip lossless decoding before writing.
  const decoded = decodeRgbPng(png)
  const back = unpackGlobe(decoded.rgb)
  let mismatches = 0
  for (let i = 0; i < globe.ground.length; i += 1) {
    if (
      back.ground[i] !== globe.ground[i]
      || back.river[i] !== globe.river[i]
      || (globe.river[i] && back.down[i] !== globe.down[i])
      || back.offshore[i] !== Math.min(60, globe.offshore[i])
    ) {
      mismatches += 1
    }
  }
  if (mismatches > 0) throw new Error(`Globe PNG round-trip failed with ${mismatches} mismatched cells.`)

  const pngPath = resolve(repoRoot, 'ui/public/world/land.png')
  const chancePath = resolve(repoRoot, 'content/world/places-by-chance.yaml')

  if (check) {
    const existingPng = readFileSync(pngPath)
    if (!existingPng.equals(png)) {
      throw new Error(`Stale ${pngPath}. Run: node ui/tools/survey-globe.ts`)
    }
    const existingYaml = readFileSync(chancePath, 'utf8')
    if (existingYaml !== chanceYaml) {
      throw new Error(`Stale ${chancePath}. Run: node ui/tools/survey-globe.ts`)
    }
    console.log(
      `Globe survey up to date: ${Math.round(png.length / 1024)} KB PNG, ${chancePlaces.length} chance places (${Math.round(performance.now() - started)} ms).`,
    )
    return
  }

  mkdirSync(dirname(pngPath), { recursive: true })
  writeFileSync(pngPath, png)
  writeFileSync(chancePath, chanceYaml, 'utf8')
  console.log(
    `Wrote ${pngPath} (${Math.round(png.length / 1024)} KB) and ${chancePath} (${chancePlaces.length} places) in ${Math.round(performance.now() - started)} ms.`,
  )
}

if (import.meta.main) {
  await main()
}
