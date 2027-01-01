import { EARTH, v3, type V3 } from '../../../domain/world/land'
import { codeOf } from '../../../domain/world/languages'
import type { Color } from '../art/palette'
import { inksFor } from '../overland/inks'
import type { Net, NetNode } from './net'

/// Who holds which ground, the same on the globe, on the map and in the hubs panel.

const pairOf = (one: string, other: string) => one < other ? `${one}:${other}` : `${other}:${one}`

export class Holds {
  private readonly count: number
  private readonly hx: Float64Array
  private readonly hy: Float64Array
  private readonly hz: Float64Array
  private readonly hLeast: Float64Array
  private readonly hInvKm: Float64Array
  /** Languages between which news travel. */
  private readonly bridged: ReadonlySet<string>
  /** The color of each hub's ground: the one that its language glows in on the globe. */
  readonly tints: readonly Color[]
  /** How far out in its hub's ground the spot lies that was asked for last: 0 in the town, 1 at the edge. */
  share = 0

  constructor(readonly nodes: readonly NetNode[], { nodes: all, edges }: Net) {
    const count = nodes.length
    this.count = count
    this.hx = new Float64Array(count)
    this.hy = new Float64Array(count)
    this.hz = new Float64Array(count)
    this.hLeast = new Float64Array(count)
    this.hInvKm = new Float64Array(count)
    for (let i = 0; i < count; i += 1) {
      const { lat, lon, radiusKm } = nodes[i]
      const km = Math.max(1, radiusKm)
      const spot: V3 = v3(lat, lon)
      this.hx[i] = spot[0]
      this.hy[i] = spot[1]
      this.hz[i] = spot[2]
      this.hLeast[i] = Math.cos(Math.min(Math.PI, km / EARTH))
      this.hInvKm[i] = EARTH / km
    }
    // It goes by all hubs there are, so that no color changes when one of them goes out of sight.
    const spoken = new Map(all.map(({ villageId, languageId }) => [villageId, languageId])), called = (languageId: string) => codeOf(languageId) ?? languageId
    const inks = inksFor([...new Set(all.map(({ languageId }) => called(languageId)))])
    this.tints = nodes.map(({ languageId }) => inks.get(called(languageId))!.tone)
    this.bridged = new Set(edges.filter(({ kind }) => kind === 'bridge' || kind === 'cable').map(({ villageA, villageB }) => pairOf(spoken.get(villageA) ?? '', spoken.get(villageB) ?? '')))
  }

  /** Which of the hubs holds a spot of the Earth, or -1 where none does. A large one reaches farther than a small one
   * beside it. */
  at(x: number, y: number, z: number): number {
    const { count, hx, hy, hz, hLeast, hInvKm } = this
    let holder = -1
    let best = 1.0001
    for (let i = 0; i < count; i += 1) {
      const near = x * hx[i] + y * hy[i] + z * hz[i]
      if (near < hLeast[i]) continue
      const share = (near >= 1 ? 0 : Math.acos(near)) * hInvKm[i]
      if (share < best) { best = share; holder = i }
    }
    this.share = best
    return holder
  }

  /** Whether a border runs between the grounds of two hubs: nobody translates between their languages. */
  parted(one: number, other: number): boolean {
    const [here, there] = [this.nodes[one].languageId, this.nodes[other].languageId]
    return here !== there && !this.bridged.has(pairOf(here, there))
  }
}
