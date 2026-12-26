// node run.mjs <script.ts> [arguments]: runs one of the scripts here without a browser. Pictures it returns are written to out/.
import { deflateSync } from 'node:zlib'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { alias, build, here } from './tools.mjs'
const [script, ...rest] = process.argv.slice(2), from = resolve(script); process.chdir(here); mkdirSync('out', { recursive: true }); const bundle = join(here, 'out', `bundle-${process.pid}.mjs`)
await build({ entryPoints: [from], bundle: true, platform: 'node', format: 'esm', outfile: bundle, loader: { '.txt': 'text' }, logLevel: 'error', alias })
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }), crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]) }
function png({ width, height, data }, scale) {
  const w = width * scale, h = height * scale, raw = Buffer.alloc((w * 4 + 1) * h), src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4, d = y * (w * 4 + 1) + 1 + x * 4; raw.set(src.subarray(s, s + 4), d) }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
try { const pictures = (await (await import(pathToFileURL(bundle))).default(...rest)) ?? {}; for (const [name, { art, scale = 1 }] of Object.entries(pictures)) { writeFileSync(join('out', `${name}.png`), png(art, scale)); console.log(`out/${name}.png`) } } finally { rmSync(bundle, { force: true }) }
