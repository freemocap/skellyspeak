import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { SIGHTS_HERE, VILLAGES } from '../central-america'
import { unpackGlobe } from '../world/earth'
import { ELSEWHERE } from '../world/elsewhere'
import { PH, PW, onPage, paintPage, pageNear } from '../world/page'
import { settle } from '../world/settle'
/** Pages from all over, painted one after the other: does every place stand on land, and how long does it take? */
export default () => {
  const globe = unpackGlobe(new Uint8Array(inflateRawSync(readFileSync('world/globe.bin')))), taken = [...VILLAGES, ...SIGHTS_HERE, ...ELSEWHERE], all = [...taken, ...settle(globe, taken)], times: number[] = []; let wet = 0, stood = 0, twice = 0; const keys = new Set<string>()
  for (const p of all) { const k = `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`; if (keys.has(k)) twice++; keys.add(k) }
  for (const [lat, lon] of [[14, -88], [40, 0], [33, 36], [-15, -70], [65, 25], [-40, 175], [28, 85], [5, 20], [-25, 135], [70, -50], [35, 135], [-2, 120]]) {
    const at = pageNear(lat, lon), here = all.map(p => onPage(at, p.lat, p.lon)).filter(p => p.x > 0 && p.y > 0 && p.x < PW && p.y < PH), t = performance.now(), work = paintPage(at, globe, here); let s = work.next(); while (!s.done) s = work.next(); times.push(Math.round(performance.now() - t)); for (const p of here) { stood++; if (s.value.ground[Math.floor(p.y) * PW + Math.floor(p.x)] === 0) wet++ }
  }
  console.log(`${all.length} places, ${twice} twice; 12 pages in ${times.join(', ')} ms; ${stood} places on them, ${wet} in the water`)
}
