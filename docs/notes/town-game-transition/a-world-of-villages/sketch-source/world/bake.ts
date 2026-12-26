import { writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { SIGHTS_HERE, VILLAGES } from '../central-america'
import { ELSEWHERE } from './elsewhere'
import { packGlobe, surveyGlobe, unpackGlobe } from './earth'
/** The globe is worked out once and carried along, so that a page only has to be unpacked. */
export default () => {
  const t = performance.now(), globe = surveyGlobe([...VILLAGES, ...SIGHTS_HERE, ...ELSEWHERE]), packed = packGlobe(globe), small = deflateRawSync(packed, { level: 9 }), back = unpackGlobe(packed)
  let wrong = 0; for (let i = 0; i < globe.ground.length; i++) if (back.ground[i] !== globe.ground[i] || back.river[i] !== globe.river[i] || (globe.river[i] && back.down[i] !== globe.down[i]) || back.offshore[i] !== Math.min(60, globe.offshore[i])) wrong++
  writeFileSync('world/globe.bin', small); console.log(`${Math.round(performance.now() - t)} ms, ${Math.round(small.length / 1024)} KB, ${wrong} cells wrong after unpacking`)
}
