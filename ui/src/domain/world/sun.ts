/** Where the sun really is, good to about a quarter of a degree. The globe's night
 * side and each village's evening come from this, so it is dark in a village when
 * it is dark in that part of the world. */

const RAD = Math.PI / 180

export interface SunPosition { lat: number; lon: number }

/** The point on Earth with the sun straight overhead at a moment in time. */
export function sunOverhead(at: Date): SunPosition {
  const days = at.getTime() / 86400000 - 10957.5
  const anomaly = (357.529 + 0.98560028 * days) * RAD
  const mean = 280.459 + 0.98564736 * days
  const ecliptic = (mean + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = (23.439 - 0.00000036 * days) * RAD
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / RAD
  const lat = Math.asin(Math.sin(tilt) * Math.sin(ecliptic)) / RAD
  const sidereal = 280.46061837 + 360.98564736629 * days
  return { lat, lon: ((((ascension - sidereal + 180) % 360) + 360) % 360) - 180 }
}

/** Height of the sun above the horizon at a place, in degrees; negative at night. */
export function sunHeight(lat: number, lon: number, at: Date): number {
  const sun = sunOverhead(at)
  return Math.asin(Math.sin(lat * RAD) * Math.sin(sun.lat * RAD)
    + Math.cos(lat * RAD) * Math.cos(sun.lat * RAD) * Math.cos((lon - sun.lon) * RAD)) / RAD
}

/** How dark it is outdoors: 0 in full daylight, 1 at night, smooth through dusk. */
export function darkness(sunDegrees: number): number {
  const t = Math.max(0, Math.min(1, (7 - sunDegrees) / 15))
  return t * t * (3 - 2 * t)
}

/** Whether a place is in its cold season: the three months after its shortest day
 * and the weeks leading up to it. */
export function isWinter(lat: number, at: Date): boolean {
  return sunOverhead(at).lat * Math.sign(lat) < -13
}
