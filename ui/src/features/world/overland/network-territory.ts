import { EARTH, KM, RAD, v3, type V3 } from '../../../domain/world/land'
import { eyeBasis, eyeQuat } from '../../../domain/world/quat'
import { bytesIn, letGo } from '../art/canvas'
import { color, type Color } from '../art/palette'
import type { Net } from '../board/net'
import { Holds } from '../board/net-holds'
import { ROUND, isFlat, type Camera, type Viewport } from './camera'
import { seenAt } from './globe-painter'
import type { Grid } from './network-pixels'
import { offPage, onPage, type PageAt } from './page'

/** The ground that each hub holds, painted over the globe or the map in squares of a few of their pixels, and the wave
 * that goes out over it when a town joins. */

const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], v => (v + 0.5) / 16)
/** About how many squares there are on the screen at most. */
const MOST = 72_000

const SEAM = color('fffcd6', 225), BORDER = color('e4b6ff', 245), RIM = color('ffeea2', 165), CHOSEN = color('fffcd6', 245)
const FRONT = color('fffce0', 245), GLOW = color('ffdd6e', 205), TAIL = color('ffb83c', 150)
const thinned = (tone: Color, alpha: number): Color => ((alpha << 24) | (tone & 0xffffff)) >>> 0

export interface TerritoryLook {
  vp: Viewport
  eye: Camera
  sheetAt: PageAt | null
  /** The pixels of what is under it. */
  grid: Grid
  net: Net
  /** The hub that is picked. */
  chosen: string | null
  /** Over the ground of the map, which one wants to see, there is less of it than over the globe. */
  onMap: boolean
}
/** A wave that goes out from a new hub: how far it is and how far it will get, in kilometers, and how much light there is
 * in it. Beyond it everything is as it was before. */
export interface Wave { from: string; km: number; to: number; light: number }

export class Territory {
  private canvas: HTMLCanvasElement | null = null
  private paper: CanvasRenderingContext2D | null = null
  private picture: ImageData | null = null
  private pixels = new Uint32Array(0)
  /** For how many squares there is room, across and down. */
  private room = { across: 0, down: 0 }
  /** How many are on the screen, how large one is there, and where the first begins. */
  private width = 0
  private height = 0
  private step = 4
  private left = 0
  private top = 0
  private holds: Holds | null = null
  private owners = new Int16Array(0)
  private shares = new Float32Array(0)
  /** Who held it before a town joined, and how far it is from there. There is no room for them as long as none does. */
  private former = new Int16Array(0)
  private formerShares = new Float32Array(0)
  private away = new Float32Array(0)
  private surveyed = ''
  private painted = ''

  /** Finds out who holds what, if the view or the network is another one than last time, and paints it. */
  draw(over: CanvasRenderingContext2D, look: TerritoryLook, wave: Wave | null): void {
    const { vp, eye, grid, net, chosen, onMap, sheetAt } = look
    const step = grid.grain * Math.max(2, Math.ceil(Math.sqrt(vp.width * vp.height / MOST) / grid.grain))
    const q = eyeQuat(eye)
    const view = [vp.width, vp.height, vp.cx, vp.cy, q[0], q[1], q[2], q[3], eye.s, sheetAt?.key ?? '', step, wave?.from ?? '', net.edges.length, ...net.nodes.map(({ villageId, radiusKm }) => `${villageId}:${radiusKm}`)].join('|')
    if (view !== this.surveyed) {
      this.surveyed = view
      this.painted = ''
      this.survey(look, step, wave?.from ?? null)
    }
    const shown = [chosen, onMap, wave?.km, wave?.light].join('|')
    if (shown !== this.painted) {
      this.painted = shown
      this.paint(chosen, onMap, wave)
      if (this.picture) this.paper?.putImageData(this.picture, 0, 0, 0, 0, this.width, this.height)
    }
    if (!this.canvas || !this.picture) return
    over.imageSmoothingEnabled = false
    over.drawImage(this.canvas, 0, 0, this.width, this.height, this.left, this.top, this.width * step, this.height * step)
  }

  /** While somebody zooms the number of squares changes with every picture, so there is only ever more room. */
  private fit(joins: boolean): void {
    const across = Math.max(this.room.across, this.width), down = Math.max(this.room.down, this.height), squares = across * down
    if (squares > this.owners.length || across > this.room.across) {
      this.room = { across, down }
      if (!this.canvas) {
        this.canvas = document.createElement('canvas')
        this.paper = this.canvas.getContext('2d')
      }
      this.canvas.width = across
      this.canvas.height = down
      this.picture = this.paper?.createImageData(across, down) ?? null
      this.pixels = this.picture ? new Uint32Array(this.picture.data.buffer) : new Uint32Array(squares)
      this.owners = new Int16Array(squares)
      this.shares = new Float32Array(squares)
    }
    const wanted = joins ? this.owners.length : 0
    if (this.away.length === wanted) return
    this.former = new Int16Array(wanted)
    this.formerShares = new Float32Array(wanted)
    this.away = new Float32Array(wanted)
  }

  private survey({ vp, eye, sheetAt, grid, net }: TerritoryLook, step: number, joins: string | null): void {
    this.step = step
    // Each square begins with a pixel of what is under it.
    this.left = grid.left < 0 ? grid.left + grid.grain - step : 0
    this.top = grid.top < 0 ? grid.top + grid.grain - step : 0
    this.width = Math.ceil((vp.width - this.left) / step)
    this.height = Math.ceil((vp.height - this.top) / step)
    this.fit(joins !== null)
    const near = net.nodes.filter(inView(vp, eye)), hub = joins === null ? undefined : net.nodes.find(({ villageId }) => villageId === joins)
    const holds = this.holds = new Holds(near, net), before = hub ? new Holds(near.filter(node => node !== hub), net) : null
    if (near.length === 0) {
      this.owners.fill(-1)
      if (before) { this.former.fill(-1); this.away.fill(Infinity) }
      return
    }
    const from: V3 = hub ? v3(hub.lat, hub.lon) : [0, 0, 0]
    // Which of those that were there before is which of those that are there now.
    const nth = before?.nodes.map(node => near.indexOf(node)) ?? []
    this.eachSquare(vp, eye, sheetAt, near, (square, x, y, z) => {
      this.owners[square] = holds.at(x, y, z)
      this.shares[square] = holds.share
      if (!before) return
      const was = before.at(x, y, z)
      this.former[square] = was < 0 ? -1 : nth[was]
      this.formerShares[square] = before.share
      this.away[square] = Math.acos(Math.max(-1, Math.min(1, x * from[0] + y * from[1] + z * from[2]))) * EARTH
    }, square => {
      this.owners[square] = -1
      if (before) { this.former[square] = -1; this.away[square] = Infinity }
    })
  }

  /** The spot of the Earth under every square inside the visible hub bounds, as a point on a ball of one. */
  private eachSquare(
    vp: Viewport,
    eye: Camera,
    sheetAt: PageAt | null,
    near: readonly { lat: number; lon: number; radiusKm: number }[],
    visit: (square: number, x: number, y: number, z: number) => void,
    space: (square: number) => void,
  ): void {
    const { width, height, left, top, step, room: { across } } = this
    if (sheetAt && isFlat(vp, eye.s, true)) {
      const middle = onPage(sheetAt, eye.lat, eye.lon)
      const lons = Array.from({ length: width }, (_, gx) => offPage(sheetAt, middle.x + (left + (gx + 0.5) * step - vp.cx) / eye.s, 0).lon * RAD)
      const cos = lons.map(Math.cos), sin = lons.map(Math.sin)
      for (let gy = 0; gy < height; gy += 1) {
        const lat = offPage(sheetAt, 0, middle.y + (top + (gy + 0.5) * step - vp.cy) / eye.s).lat * RAD, up = Math.sin(lat), out = Math.cos(lat)
        for (let gx = 0; gx < width; gx += 1) visit(gy * across + gx, out * cos[gx], up, out * sin[gx])
      }
      return
    }
    const radius = eye.s * ROUND
    const { right: [rx, ry, rz], up: [ux, uy, uz], front: [fx, fy, fz] } = eyeBasis(eye)
    // Compute the exact screen-square bounding box of all visible hub discs so empty ocean/space skips spherical math.
    let minGx = width, maxGx = -1, minGy = height, maxGy = -1
    for (let i = 0; i < near.length; i += 1) {
      const { lat, lon, radiusKm } = near[i]
      const seen = seenAt(eye, { lat, lon })
      const sx = vp.cx + seen.x * radius
      const sy = vp.cy + seen.y * radius
      const pad = 2 * Math.sin(Math.min(Math.PI, radiusKm / EARTH) * 0.5) * radius + step * 2
      const x0 = Math.max(0, Math.floor((sx - pad - left) / step))
      const x1 = Math.min(width - 1, Math.ceil((sx + pad - left) / step))
      const y0 = Math.max(0, Math.floor((sy - pad - top) / step))
      const y1 = Math.min(height - 1, Math.ceil((sy + pad - top) / step))
      if (x0 < minGx) minGx = x0
      if (x1 > maxGx) maxGx = x1
      if (y0 < minGy) minGy = y0
      if (y1 > maxGy) maxGy = y1
    }
    this.owners.fill(-1)
    if (this.former.length > 0) { this.former.fill(-1); this.away.fill(Infinity) }
    if (maxGx < minGx || maxGy < minGy) return
    const invRadius = 1 / radius
    for (let gy = minGy; gy <= maxGy; gy += 1) {
      const y = -(top + (gy + 0.5) * step - vp.cy) * invRadius
      const yy = y * y
      if (yy >= 1) continue
      const rowBase = gy * across
      const span = Math.sqrt(1 - yy) * radius
      const gx0 = Math.max(minGx, Math.floor((vp.cx - span - left) / step))
      const gx1 = Math.min(maxGx, Math.ceil((vp.cx + span - left) / step))
      const yux = y * ux, yuy = y * uy, yuz = y * uz
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const x = (left + (gx + 0.5) * step - vp.cx) * invRadius, flat = x * x + yy
        if (flat >= 1) { space(rowBase + gx); continue }
        const z = Math.sqrt(1 - flat)
        const wx = x * rx + yux + z * fx
        const wy = x * ry + yuy + z * fy
        const wz = x * rz + yuz + z * fz
        visit(rowBase + gx, wx, wz, wy)
      }
    }
  }

  private paint(chosen: string | null, onMap: boolean, wave: Wave | null): void {
    const { width, height, room: { across }, pixels, holds, away } = this
    if (!holds) return
    const picked = holds.nodes.findIndex(({ villageId }) => villageId === chosen), tones = holds.tints.map(tint => thinned(tint, 95))
    for (let gy = 0; gy < height; gy += 1) for (let gx = 0; gx < width; gx += 1) {
      const square = gy * across + gx, dots = BAYER[(gy & 3) * 4 + (gx & 3)], beyond = wave !== null && away[square] > wave.km
      if (wave && !beyond) {
        // Its front is the brightest. Behind it the light gets less from dot to dot.
        const behind = (wave.km - away[square]) / wave.to
        if (dots < (1.25 - behind / 0.26) * wave.light) { pixels[square] = behind < 0.035 ? FRONT : behind < 0.12 ? GLOW : TAIL; continue }
      }
      const owners = beyond ? this.former : this.owners, owner = owners[square]
      if (owner < 0) { pixels[square] = 0; continue }
      const west = gx > 0 ? owners[square - 1] : owner, east = gx + 1 < width ? owners[square + 1] : owner
      const north = gy > 0 ? owners[square - across] : owner, south = gy + 1 < height ? owners[square + across] : owner
      const other = west >= 0 && west !== owner ? west : east >= 0 && east !== owner ? east : north >= 0 && north !== owner ? north : south >= 0 && south !== owner ? south : -1
      if (other >= 0) pixels[square] = holds.parted(owner, other) ? BORDER : SEAM
      else if (west < 0 || east < 0 || north < 0 || south < 0) pixels[square] = owner === picked ? CHOSEN : RIM
      else {
        // The land is as it is. Only out at the edge there are more and more dots of the language's color.
        pixels[square] = !onMap && dots < (beyond ? this.formerShares : this.shares)[square] ** 6 * 0.8 ? tones[owner] : 0
      }
    }
  }

  get bytes(): number { return this.pixels.byteLength + bytesIn(this.canvas) + this.owners.byteLength + this.shares.byteLength + this.former.byteLength + this.formerShares.byteLength + this.away.byteLength }
  /** Gives back what it takes. It is there again with the next picture. */
  rest(): void {
    letGo(this.canvas)
    this.picture = null
    this.room = { across: 0, down: 0 }
    this.surveyed = this.painted = ''
    this.pixels = new Uint32Array(0)
    this.owners = this.former = new Int16Array(0)
    this.shares = this.formerShares = this.away = new Float32Array(0)
  }
}

/** Whether any of a hub's ground can be on the screen. */
function inView(vp: Viewport, eye: Camera): (hub: { lat: number; lon: number; radiusKm: number }) => boolean {
  const [x, y, z] = v3(eye.lat, eye.lon), wide = Math.hypot(vp.width, vp.height) / eye.s * KM / EARTH, seen = wide >= 1 ? Math.PI / 2 : Math.asin(wide)
  return ({ lat, lon, radiusKm }) => { const at = v3(lat, lon); return Math.acos(Math.max(-1, Math.min(1, at[0] * x + at[1] * y + at[2] * z))) < seen + radiusKm / EARTH }
}
