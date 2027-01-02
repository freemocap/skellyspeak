import { EARTH, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { eyeQuat } from '../../../domain/world/quat'
import type { SkellyNetSnapshot } from '../../../state/world/board'
import { color } from '../art/palette'
import { missOf, type Net } from '../board/net'
import { LIGHTS_COME, PICTURES_GROW, baseScale, closest, isFlat, leavesFrom, leavesTo, lightGrain, placeGrain, type Camera, type Viewport } from './camera'
import { coming } from './motion'
import { joinAt, planJoin, type JoinMoment, type JoinPlan } from './network-join'
import { drawAim, drawFlash, drawPlates, drawSteps, housesAt, type Box, type Placed } from './network-marks'
import { PixelSheet, type Grid } from './network-pixels'
import { Territory } from './network-territory'
import { LIT, drawGap, drawLink, drawReach, type Lines, type Town } from './network-ways'
import { offPage, onPage, pageNear, type PageAt } from './page'

/** SkellyNet over the globe and the map one walks on: the ground of each hub, what links it to others, how far it has got,
 * and the moment in which a town joins. All of it is in the pixels of what is under it. */

const SPARK = color('ffcc4a'), REACH = color('ffe084', 200)
/** For so many seconds it waits for a network that knows the town that has joined. */
const PATIENCE = 1.5
/** How many small lights go out with the wave. */
const SPARKS = 16
/** Between which distances the steps of the hubs come, counted from the scale at which the map begins that one walks on.
 * Their plates are there with the lights of their towns, before anybody can see a line between them. */
const STEPS_COME = [0.085, 0.125] as const
/** From where to where all of it goes on the way down into a village, by how close one gets on the map. Its pixels are
 * those of the map, and beside those of the village they would be blocks. */
const GOES = [1.05, 1.7] as const
/** Links from the ones that lie lowest to the ones that lie on top. */
const LAYERS = ['border', 'road', 'bridge', 'cable']
const NOBODY: ReadonlySet<string> = new Set()

type Seen = { x: number; y: number; front: number }
type Project = (at: At) => Seen

export interface SkellyNetDrawArgs {
  vp: Viewport
  eye: Camera
  sheetAt: PageAt | null
  network: SkellyNetSnapshot | null
  project: Project
  selectedPlaceId: string | null
  clock: number
  still: boolean
  globeGrain: number
  /** Over the map that one walks on, and no longer over the globe. */
  onFlatMap?: boolean
  /** A place of the map by its id. A town that nobody has cleared yet is on the map, but not on the network. */
  placeOf?: (placeId: string) => Placed | null
  /** The camera is on its way to where one sees a town join. Until it is there nothing of that town is to be seen. */
  hold?: boolean
}

/** Where one gets from a place by going so many kilometers in one direction. */
function awayFrom({ lat, lon }: At, turn: number, km: number): At {
  const up = lat * RAD, far = km / EARTH, there = Math.asin(Math.max(-1, Math.min(1, Math.sin(up) * Math.cos(far) + Math.cos(up) * Math.sin(far) * Math.cos(turn))))
  return { lat: there / RAD, lon: turned(lon + Math.atan2(Math.sin(turn) * Math.sin(far) * Math.cos(up), Math.cos(far) - Math.sin(up) * Math.sin(there)) / RAD) }
}
/** The pixels of what is under the network. Those of the globe stay where they are on the screen, and those of the map go
 * along with the land. */
function gridUnder({ vp, eye, sheetAt, globeGrain }: SkellyNetDrawArgs): Grid {
  const grain = globeGrain + (placeGrain(vp, eye.s) - globeGrain) * coming(eye.s / baseScale(vp), ...PICTURES_GROW)
  if (!sheetAt || !isFlat(vp, eye.s, true)) return { grain, left: 0, top: 0 }
  const { x, y } = onPage(sheetAt, eye.lat, eye.lon), first = (middle: number, spot: number) => { const off = (middle - spot * eye.s) % grain; return off > 0 ? off - grain : off }
  return { grain, left: first(vp.cx, x), top: first(vp.cy, y) }
}
/** Where a town is on the screen. From close by it stands on the tile that it has on the map, as its picture does. */
function standing({ vp, eye, sheetAt, project }: SkellyNetDrawArgs): Project {
  const near = coming(eye.s / baseScale(vp), ...PICTURES_GROW), plane = sheetAt ?? pageNear(eye.lat, eye.lon)
  return at => {
    const there = project(at)
    if (near <= 0) return there
    const { x, y } = onPage(plane, at.lat, at.lon), on = project(offPage(plane, Math.floor(x) + 0.5, Math.floor(y) + 1))
    return { x: there.x + (on.x - there.x) * near, y: there.y + (on.y - there.y) * near, front: there.front }
  }
}

/** A town that joins, as long as that goes on. */
interface Joined { plan: JoinPlan; now: JoinMoment }

export class SkellyNetPainter {
  private readonly sheet = new PixelSheet()
  private readonly marksSheet = new PixelSheet()
  private readonly ground = new Territory()
  /** What stands over the houses: it waits for them to be drawn. */
  private marks: (() => void) | null = null
  private lastSheetKey = ''
  private lastMarksKey = ''
  private reachCache: { key: string; points: At[] } | null = null
  /** How much of all this is left, from 0 to 1. */
  private left = 1
  private event: { villageId: string; asked: number | null; begun: number | null; plan: JoinPlan | null } | null = null
  /** The places whose names have to be readable while a town joins. */
  naming: ReadonlySet<string> = NOBODY
  /** The place of the town that the chosen hub is a little short of. A line leads there, so there has to be something. */
  goal: string | null = null
  /** To how many towns the line of the new one has got by now, from the first picture of its wave on. */
  linked: number | null = null

  /** A town is new on the network: with the next pictures its lines go out to the others. */
  join(villageId: string): void { this.event = { villageId, asked: null, begun: null, plan: null } }
  /** Whether that still goes on, so that there have to be more pictures. */
  get joining(): boolean { return this.event !== null }

  private follow({ network, clock, still, hold }: SkellyNetDrawArgs): Joined | null {
    const { event } = this
    if (!event) return null
    event.asked ??= clock
    event.plan ??= network && planJoin(network, event.villageId)
    if (event.plan && !hold) event.begun ??= clock
    const now = event.plan && joinAt(event.plan, event.begun === null ? -1 : clock - event.begun)
    if (still || now?.over || (!now && clock - event.asked > PATIENCE)) {
      this.event = null
      this.naming = NOBODY
      this.linked = null
      return null
    }
    if (now?.begun) this.linked = event.plan!.links.filter(({ villageId }) => now.ran(villageId) === 1).length
    if (now && now.names.length !== this.naming.size) this.naming = new Set(now.names)
    return event.plan && now && { plan: event.plan, now }
  }

  /** Everything that lies on the ground, before anybody draws the places on it. */
  draw(ctx: CanvasRenderingContext2D, args: SkellyNetDrawArgs): void {
    const joined = this.follow(args), { vp, eye, sheetAt, project, selectedPlaceId, clock, still, onFlatMap = false, placeOf } = args, network: Net | null = args.network
    this.goal = this.marks = null
    this.left = 1 - coming(eye.s / closest(vp), ...GOES)
    if (!network || network.nodes.length === 0 || this.left === 0) return
    const { sheet } = this, grid = gridUnder(args), close = eye.s / baseScale(vp), stands = standing(args)
    // Where houses would stand on each other the map moves them apart, and the net goes along with them.
    const standsAt = (node: { placeId: string } & At): At => placeOf?.(node.placeId)?.at ?? node
    const towns = new Map(network.nodes.map((node): [string, Town] => [node.villageId, { node, ...stands(standsAt(node)) }]))
    const chosen = joined?.plan.hub.villageId ?? network.nodes.find(({ placeId }) => placeId === selectedPlaceId)?.villageId ?? network.activeVillageId
    const picked = towns.get(chosen ?? ''), focus = picked && picked.front > 0.08 ? picked : null

    // Whoever is down on the leaves of the map wants to see the land.
    const much = 1 - coming(eye.s, leavesFrom(vp), leavesTo(vp)), to = joined?.plan.hub.maxLinkKm ?? 0
    if (much > 0) {
      ctx.globalAlpha = much
      this.ground.draw(ctx, { vp, eye, sheetAt, grid, net: network, chosen, onMap: onFlatMap }, joined && { from: joined.plan.hub.villageId, km: joined.now.wave * to, to, light: joined.now.light })
      ctx.globalAlpha = 1
    }

    const animStep = still ? 0 : Math.floor(clock * 15)
    const q = eyeQuat(eye)
    const sheetKey = joined
      ? ''
      : `${vp.width}|${vp.height}|${vp.cx}|${vp.cy}|${q[0].toFixed(5)}|${q[1].toFixed(5)}|${q[2].toFixed(5)}|${q[3].toFixed(5)}|${eye.s.toFixed(3)}|${sheetAt?.key ?? ''}|${grid.grain}|${grid.left}|${grid.top}|${chosen ?? ''}|${onFlatMap}|${network.nodes.length}|${network.edges.length}|${animStep}`
    const steps = coming(close, ...STEPS_COME)
    const bare = (placeId: string) => (placeOf?.(placeId)?.sign ?? 1) < 0.5
    const house = lightGrain(vp), radiusOf = (placeId: string) => Math.round(Math.max(house * 4.2, (placeOf?.(placeId)?.light ?? 0) + house) / grid.grain) + 2

    if (sheetKey !== '' && sheetKey === this.lastSheetKey) {
      ctx.globalAlpha = this.left
      this.sheet.drawCached(ctx)
      ctx.globalAlpha = 1
      if (steps >= 0.5 && this.lastMarksKey === sheetKey) {
        this.marks = () => {
          ctx.globalAlpha = this.left
          this.marksSheet.drawCached(ctx)
          ctx.globalAlpha = 1
        }
      }
      return
    }
    this.lastSheetKey = sheetKey

    sheet.open(vp.width, vp.height, grid)
    const houses = new Map([...towns.values()].flatMap((town): [Town, Box][] => {
      const { x, y, front, node } = town, beyond = 400
      const box = front < 0.06 || x < -beyond || y < -beyond || x > vp.width + beyond || y > vp.height + beyond ? null : housesAt(sheet.on(town), placeOf?.(node.placeId))
      return box ? [[town, box]] : []
    }))
    // Houses stand in front of whatever leads to them. Over the globe they are drawn later anyway.
    const before = onFlatMap ? [...houses.values()] : []
    const lines: Lines = {
      sheet, project, ratio: vp.ratio, clock, still,
      // As fine as the globe from far off, and as broad as a trail on the map.
      wide: (close < 0.3 ? 1 : close < 0.75 ? 2 : 3) + (vp.ratio / grid.grain > 0.8 ? 1 : 0),
      hidden: (x, y) => before.some(({ left, right, top, foot }) => x > left && x < right && y > top + 2 && y < foot),
    }
    if (focus && (!joined || joined.now.wave > 0.97)) {
      const { maxLinkKm: km } = focus.node, dots = Math.min(720, Math.max(16, Math.round(2 * Math.PI * km / KM * eye.s / grid.grain / (lines.wide + 5))))
      const origin = standsAt(focus.node)
      const reachKey = `${focus.node.villageId}|${origin.lat.toFixed(4)}|${origin.lon.toFixed(4)}|${km}|${dots}`
      if (this.reachCache?.key !== reachKey) {
        this.reachCache = { key: reachKey, points: Array.from({ length: dots }, (_, nth) => awayFrom(origin, nth / dots * 2 * Math.PI, km)) }
      }
      drawReach(lines, this.reachCache.points, REACH)
    }
    const aim = focus && (!joined || joined.plan.miss) ? this.drawMiss(lines, network, focus, towns, stands, placeOf, joined?.now ?? null) : null

    // The light of a town is a small house, or larger than one, and its plate comes out from behind it.
    const plates = coming(eye.s / vp.fit, ...LIGHTS_COME), awaited = joined && !joined.now.begun ? focus : null
    const shown = plates > 0 ? [...towns.values()].filter(town => town.front > 0.08 && town !== awaited && !bare(town.node.placeId)) : []
    drawPlates(sheet, shown.filter(town => !houses.has(town)).map(town => ({ ...sheet.on(town), radius: Math.round(radiusOf(town.node.placeId) * plates), rank: town.node.rank, chosen: town === focus && plates === 1 })))
    // What links them goes from house to house, over the plates.
    this.drawLinks(lines, network, towns, joined, vp)
    if (joined) this.drawEvent(lines, joined, standsAt(joined.plan.hub), towns, houses)
    this.lay(ctx)
    if (steps < 0.5) { this.lastMarksKey = ''; return }
    this.lastMarksKey = sheetKey
    this.marks = () => {
      this.marksSheet.open(vp.width, vp.height, grid)
      for (const town of shown) {
        const { x, y } = this.marksSheet.on(town)
        drawSteps(this.marksSheet, { x, y: (houses.get(town)?.top ?? y - radiusOf(town.node.placeId)) - 3 + (1 - steps) * 8 }, lines.wide, town.node.rank)
      }
      if (aim && !bare(aim.id)) drawAim(this.marksSheet, this.marksSheet.on(aim.town), aim.houses, lines.wide, still ? 0 : Math.floor(clock * 2.5) % 2)
      ctx.globalAlpha = this.left
      this.marksSheet.lay(ctx)
      ctx.globalAlpha = 1
    }
  }
  /** The marks that belong over the houses: what rank a hub has, and which town to aim at. To be called once after each
   * `draw`, as soon as the places are there. */
  drawOver(ctx: CanvasRenderingContext2D): void {
    if (!this.marks) return
    const run = this.marks
    this.marks = null
    run()
    void ctx
  }
  private lay(ctx: CanvasRenderingContext2D): void {
    ctx.globalAlpha = this.left
    this.sheet.lay(ctx)
    ctx.globalAlpha = 1
  }

  /** The way to the town that a hub is a little short of. Says where that is, once the way is all there. */
  private drawMiss(lines: Lines, network: Net, focus: Town, towns: ReadonlyMap<string, Town>, stands: Project, placeOf: SkellyNetDrawArgs['placeOf'], now: JoinMoment | null): { id: string; town: Seen; houses: Box | null } | null {
    const miss = missOf(network, focus.node.villageId)
    if (!miss) return null
    const online = towns.get(miss.otherId), id = online?.node.placeId ?? miss.otherId, placed = placeOf?.(id) ?? null, place = online?.node ?? placed?.at
    if (!place) return null
    const town = online ?? stands(place)
    if (town.front < 0.06) return null
    this.goal = id
    // The gap is where the links of the one that reaches farther end.
    const farther = online !== undefined && online.node.maxLinkKm > focus.node.maxLinkKm, missing = Math.min(1, miss.shortKm / Math.max(1, kmTo(focus.node, place)))
    drawGap(lines, farther ? town : focus, farther ? focus : town, missing, now?.gap ?? 1)
    if (now && now.gap < 1) return null
    const { sheet, wide, hidden } = lines, houses = housesAt(sheet.on(town), placed), light = (now?.flash(miss.otherId) ?? 0) * 0.5
    if (light > 0) drawFlash(sheet, sheet.on(town), houses, wide, light, false, hidden)
    return { id, town, houses }
  }

  private drawLinks(lines: Lines, { edges }: Net, towns: ReadonlyMap<string, Town>, joined: Joined | null, { width, height, ratio }: Viewport): void {
    const beyond = 180 * ratio, hub = joined?.plan.hub.villageId
    for (const edge of [...edges].sort((one, other) => LAYERS.indexOf(one.kind) - LAYERS.indexOf(other.kind) || Number(other.feeder) - Number(one.feeder))) {
      const one = towns.get(edge.villageA), other = towns.get(edge.villageB)
      if (!one || !other || one.front < 0.06 || other.front < 0.06) continue
      if (Math.max(one.x, other.x) < -beyond || Math.max(one.y, other.y) < -beyond || Math.min(one.x, other.x) > width + beyond || Math.min(one.y, other.y) > height + beyond) continue
      // From a new town they go out. Otherwise what travels on them goes from the smaller town to the larger one.
      const mine = edge.villageA === hub || edge.villageB === hub, turn = mine ? edge.villageB === hub : edge.feeder && one.node.radiusKm > other.node.radiusKm
      const [from, to] = turn ? [other, one] : [one, other]
      const ran = !joined || !mine ? 1 : edge.kind === 'border' ? 1 - joined.now.light : joined.now.ran(to.node.villageId)
      if (ran <= 0) continue
      const head = drawLink(lines, edge, from, to, ran)
      if (ran < 1 && edge.kind !== 'border') lines.sheet.sparkle(head.x, head.y, lines.wide + 1 + Math.floor(lines.clock * 14) % 2, SPARK, LIT)
    }
  }

  /** The sparks that fly before the wave, and the light at each town that a line has just reached. */
  private drawEvent({ sheet, clock, project, wide, hidden }: Lines, { plan: { hub, miss }, now }: Joined, from: At, towns: ReadonlyMap<string, Town>, houses: ReadonlyMap<Town, Box>): void {
    if (now.begun && now.light > 0.15) for (let nth = 0; nth < SPARKS; nth += 1) {
      const lot = Math.abs(Math.sin(nth * 91.7) * 43758.5453) % 1, spot = project(awayFrom(from, (nth + lot * 0.8) / SPARKS * 2 * Math.PI, now.wave * hub.maxLinkKm * (1.03 + lot * 0.14)))
      if (spot.front < 0.06) continue
      const { x, y } = sheet.on(spot)
      sheet.sparkle(x, y, wide + (Math.floor(clock * 10) + nth) % 3, SPARK, LIT)
    }
    for (const town of towns.values()) {
      const { villageId } = town.node, power = villageId === miss?.otherId ? 0 : now.flash(villageId)
      // The new town itself has its wave, and needs no ring.
      if (power > 0 && town.front > 0.06) drawFlash(sheet, sheet.on(town), houses.get(town) ?? null, wide, power, villageId !== hub.villageId, hidden)
    }
  }

  /** Nobody wants to see it at the moment. */
  hide(): void { this.goal = this.marks = null; this.lastSheetKey = ''; this.lastMarksKey = '' }
  get bytes(): number { return this.sheet.bytes + this.marksSheet.bytes + this.ground.bytes }
  /** Gives back what it takes. It is there again with the next picture. */
  rest(): void {
    this.lastSheetKey = ''
    this.lastMarksKey = ''
    this.reachCache = null
    this.sheet.rest()
    this.marksSheet.rest()
    this.ground.rest()
  }
}
