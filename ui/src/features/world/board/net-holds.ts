import { EARTH, v3, type V3 } from '../../../domain/world/land'
import { codeOf } from '../../../domain/world/languages'
import type { Color } from '../art/palette'
import { inksFor } from '../overland/inks'
import type { Net, NetNode } from './net'

/// Who holds which ground, the same on the globe, on the map and in the hubs panel.

const pairOf = (one: string, other: string) => one < other ? `${one}:${other}` : `${other}:${one}`

export class Holds {
  private readonly held: readonly { spot: V3; /** The cosine of how far it goes. */ least: number; km: number }[]
  /** Languages between which news travel. */
  private readonly bridged: ReadonlySet<string>
  /** The color of each hub's ground: the one that its language glows in on the globe. */
  readonly tints: readonly Color[]
  /** How far out in its hub's ground the spot lies that was asked for last: 0 in the town, 1 at the edge. */
  share = 0

  constructor(readonly nodes: readonly NetNode[], { nodes: all, edges }: Net) {
    this.held = nodes.map(({ lat, lon, radiusKm }) => { const km = Math.max(1, radiusKm); return { spot: v3(lat, lon), least: Math.cos(Math.min(Math.PI, km / EARTH)), km } })
    // It goes by all hubs there are, so that no color changes when one of them goes out of sight.
    const spoken = new Map(all.map(({ villageId, languageId }) => [villageId, languageId])), called = (languageId: string) => codeOf(languageId) ?? languageId
    const inks = inksFor([...new Set(all.map(({ languageId }) => called(languageId)))])
    this.tints = nodes.map(({ languageId }) => inks.get(called(languageId))!.tone)
    this.bridged = new Set(edges.filter(({ kind }) => kind === 'bridge' || kind === 'cable').map(({ villageA, villageB }) => pairOf(spoken.get(villageA) ?? '', spoken.get(villageB) ?? '')))
  }

  /** Which of the hubs holds a spot of the Earth, or -1 where none does. A large one reaches farther than a small one
   * beside it. */
  at(x: number, y: number, z: number): number {
    let holder = -1
    this.share = 1.0001
    for (let i = 0; i < this.held.length; i += 1) {
      const { spot, least, km } = this.held[i], near = x * spot[0] + y * spot[1] + z * spot[2]
      if (near < least) continue
      const share = Math.acos(Math.min(1, near)) * EARTH / km
      if (share < this.share) { this.share = share; holder = i }
    }
    return holder
  }

  /** Whether a border runs between the grounds of two hubs: nobody translates between their languages. */
  parted(one: number, other: number): boolean {
    const [here, there] = [this.nodes[one].languageId, this.nodes[other].languageId]
    return here !== there && !this.bridged.has(pairOf(here, there))
  }
}
