import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedScene } from '../../../domain/localization'
import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { KINDS, RAD, kmTo } from '../../../domain/world/land'
import {
  boardLanguageName,
  formatPopulation,
  type BoardAuthorProfileView,
  type SkellyNetSnapshot,
} from '../../../state/world/board'
import { GLOBE, channels, color, mix, type Color } from '../art/palette'
import { Portrait } from '../Portrait'
import { Glyph } from '../PixelArt'
import { roleLabel } from '../residents'

const MINI_W = 224
const MINI_H = 108
const GRID_W = 112
const GRID_H = 54

const DUSK_TINT = color('182048')
const OCEAN_TONES: readonly Color[] = GLOBE.ocean.map(tone => mix(tone, DUSK_TINT, 0.28))
const LAND_TONES: readonly (readonly [Color, Color, Color])[] = KINDS.map(kind => {
  const [s, b, l] = GLOBE.land[kind]
  return [
    mix(color(s), DUSK_TINT, 0.2),
    mix(color(b), DUSK_TINT, 0.16),
    mix(color(l), DUSK_TINT, 0.14),
  ] as const
})

const GOLD = color('ffd466')
const BORDER = color('d9a6ff')
const CABLE = color('5cd8c4')
const ACTIVE = color('86e4ff')
const INK = color('1b1f45')
const SIGHTLINE = color('fff2b8')

function canvasColor(c: Color): string {
  const [r, g, b] = channels(c)
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/** Renders a live pixel-art regional mini-map from SkellySpeak's real `Globe` terrain showing
 * where the neighbor lives relative to Skelly's current village and the SkellyNet links between them. */
function NeighborMiniMap({
  profile,
  globe,
  network,
}: {
  profile: BoardAuthorProfileView
  globe: Globe | null
  network: SkellyNetSnapshot | null
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const activeNode = useMemo(
    () => network?.nodes.find(n => n.villageId === network.activeVillageId) ?? null,
    [network],
  )

  const bounds = useMemo(() => {
    const lats = [profile.lat]
    const lons = [profile.lon]
    if (activeNode && activeNode.villageId !== profile.villageId) {
      const dist = kmTo({ lat: profile.lat, lon: profile.lon }, { lat: activeNode.lat, lon: activeNode.lon })
      if (dist <= 6500) {
        lats.push(activeNode.lat)
        lons.push(activeNode.lon)
      }
    }
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const minLon = Math.min(...lons)
    const maxLon = Math.max(...lons)
    const centerLat = Math.max(-68, Math.min(72, (minLat + maxLat) / 2))
    const centerLon = (minLon + maxLon) / 2
    const cosLat = Math.max(0.4, Math.cos(centerLat * RAD))
    const spanLon = Math.max(22, Math.min(140, Math.max((maxLon - minLon) * 1.7 + 14, ((maxLat - minLat) * 1.8 + 10) * (MINI_W / MINI_H) / cosLat)))
    const spanLat = Math.min(130, (spanLon * cosLat * MINI_H) / MINI_W)
    return {
      lon0: centerLon - spanLon / 2,
      lon1: centerLon + spanLon / 2,
      lat0: centerLat - spanLat / 2,
      lat1: centerLat + spanLat / 2,
      spanLon,
      spanLat,
    }
  }, [profile.lat, profile.lon, profile.villageId, activeNode])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const project = (lat: number, lon: number) => ({
      x: ((lon - bounds.lon0) / bounds.spanLon) * MINI_W,
      y: ((bounds.lat1 - lat) / bounds.spanLat) * MINI_H,
    })

    if (globe) {
      const off = document.createElement('canvas')
      off.width = GRID_W
      off.height = GRID_H
      const octx = off.getContext('2d')
      if (octx) {
        const img = octx.createImageData(GRID_W, GRID_H)
        const data = img.data
        for (let py = 0; py < GRID_H; py += 1) {
          const lat = bounds.lat1 - ((py + 0.5) / GRID_H) * bounds.spanLat
          for (let px = 0; px < GRID_W; px += 1) {
            const lon = bounds.lon0 + ((px + 0.5) / GRID_W) * bounds.spanLon
            const ci = cellAt(lat, lon)
            const ground = globe.ground[ci]
            const idx = (py * GRID_W + px) * 4
            let c: Color
            if (ground === 0) {
              const depth = Math.min(OCEAN_TONES.length - 1, Math.floor(globe.offshore[ci] / 10))
              c = OCEAN_TONES[depth]
            } else if (globe.river[ci] > 1) {
              c = OCEAN_TONES[0]
            } else {
              const ramp = LAND_TONES[ground - 1] ?? LAND_TONES[0]
              const relief = globe.relief[ci]
              c = relief >= 180 ? ramp[2] : relief <= 75 ? ramp[0] : ramp[1]
            }
            const [r, g, b] = channels(c)
            data[idx] = r
            data[idx + 1] = g
            data[idx + 2] = b
            data[idx + 3] = 255
          }
        }
        octx.putImageData(img, 0, 0)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(off, 0, 0, MINI_W, MINI_H)
      }
    } else {
      ctx.fillStyle = canvasColor(INK)
      ctx.fillRect(0, 0, MINI_W, MINI_H)
    }

    // Draw SkellyNet edges visible inside the regional viewport
    const nodeByVid = new Map((network?.nodes ?? []).map(n => [n.villageId, n]))
    for (const edge of network?.edges ?? []) {
      const a = nodeByVid.get(edge.villageA)
      const b = nodeByVid.get(edge.villageB)
      if (!a || !b) continue
      const pa = project(a.lat, a.lon)
      const pb = project(b.lat, b.lon)
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(pa.x, pa.y)
      ctx.lineTo(pb.x, pb.y)
      if (edge.kind === 'border') {
        ctx.strokeStyle = canvasColor(BORDER)
        ctx.setLineDash([4, 3])
        ctx.lineWidth = 1.6
      } else if (edge.kind === 'cable') {
        ctx.strokeStyle = canvasColor(CABLE)
        ctx.setLineDash([5, 3])
        ctx.lineWidth = 1.8
      } else {
        ctx.strokeStyle = canvasColor(GOLD)
        ctx.lineWidth = edge.feeder ? 1.4 : 2.1
      }
      ctx.stroke()
      ctx.restore()
    }

    // Dotted sightline to active village when not directly linked
    const targetPt = project(profile.lat, profile.lon)
    if (activeNode && activeNode.villageId !== profile.villageId) {
      const actPt = project(activeNode.lat, activeNode.lon)
      if (profile.hops === null) {
        ctx.save()
        ctx.globalAlpha = 0.55
        ctx.strokeStyle = canvasColor(SIGHTLINE)
        ctx.setLineDash([2, 4])
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(actPt.x, actPt.y)
        ctx.lineTo(targetPt.x, targetPt.y)
        ctx.stroke()
        ctx.restore()
      }
      // Active village pin ("You")
      ctx.fillStyle = canvasColor(INK)
      ctx.beginPath()
      ctx.arc(actPt.x, actPt.y, 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = canvasColor(ACTIVE)
      ctx.beginPath()
      ctx.arc(actPt.x, actPt.y, 3.6, 0, Math.PI * 2)
      ctx.fill()
    }

    // Neighbor village highlight pin
    ctx.strokeStyle = canvasColor(GOLD)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(targetPt.x, targetPt.y, 9.5, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = canvasColor(INK)
    ctx.beginPath()
    ctx.arc(targetPt.x, targetPt.y, 6, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = canvasColor(GOLD)
    ctx.beginPath()
    ctx.arc(targetPt.x, targetPt.y, 4, 0, Math.PI * 2)
    ctx.fill()
  }, [bounds, globe, network, profile, activeNode])

  return (
    <canvas
      ref={canvasRef}
      className="board-mini-map"
      width={MINI_W}
      height={MINI_H}
      aria-label={profile.villageName}
    />
  )
}

/** Interactive pixel-art author avatar with hover + click Neighbor Dossier & Live Mini-Map popover. */
export function NeighborAvatar({
  profile,
  isLearner,
  size = 'md',
  globe,
  network,
  onSelectPlace,
  onFilterVillage,
}: {
  profile: BoardAuthorProfileView | null
  isLearner: boolean
  size?: 'sm' | 'md'
  globe: Globe | null
  network: SkellyNetSnapshot | null
  onSelectPlace?: (placeId: string) => void
  onFilterVillage?: (villageId: string) => void
}) {
  const tr = useI18n()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => clearTimer, [])

  if (isLearner || !profile) {
    return (
      <span
        className="board-avatar"
        data-size={size}
        data-learner={isLearner ? '' : undefined}
        aria-hidden="true"
      >
        <Glyph name={isLearner ? 'home' : 'strand'} scale={size === 'sm' ? 1.5 : 2} />
      </span>
    )
  }

  const distanceText = profile.hops === 0
    ? tr('Here')
    : profile.hops !== null
      ? profile.distanceKm !== null
        ? tr('{count} towns away · {km} km', { count: profile.hops, km: profile.distanceKm })
        : tr('{count} towns away', { count: profile.hops })
      : profile.distanceKm !== null
        ? tr('Unlinked · {km} km', { km: profile.distanceKm })
        : tr('Unlinked')

  const langName = boardLanguageName(tr.locale, profile.languageId, profile.varietyId)
  const hubPeopleK = network?.nodes.find(n => n.villageId === profile.villageId)?.peopleK ?? null
  const customOccupation = profile.occupation && profile.occupation !== profile.role ? translatedScene(tr.locale, profile.occupation) : null
  const roleTitle = customOccupation ?? roleLabel(profile.role, tr) ?? tr('Neighbor')

  return (
    <span
      ref={wrapRef}
      className="board-avatar-wrap"
      onMouseEnter={() => {
        clearTimer()
        timerRef.current = setTimeout(() => setOpen(true), 160)
      }}
      onMouseLeave={() => {
        clearTimer()
        timerRef.current = setTimeout(() => setOpen(false), 200)
      }}
    >
      <button
        type="button"
        className="board-avatar"
        data-size={size}
        aria-label={tr('About {name}', { name: profile.name })}
        aria-expanded={open}
        onClick={() => {
          clearTimer()
          setOpen(value => !value)
        }}
      >
        <Portrait
          look={profile.look}
          id={profile.npcId}
          frame={size === 'sm' ? 24 : 36}
          scale={size === 'sm' ? 0.72 : 1}
        />
      </button>

      {open && (
        <div className="board-dossier" role="dialog" aria-label={profile.name}>
          <NeighborMiniMap profile={profile} globe={globe} network={network} />

          <div className="board-dossier-profile">
            <span className="board-dossier-face">
              <Portrait look={profile.look} id={profile.npcId} close scale={1.15} />
            </span>
            <div className="board-dossier-who">
              <strong dir="auto">{profile.name}</strong>
              <span className="board-dossier-sub" dir="auto">
                {roleTitle} · {profile.villageName}
              </span>
              <span className="board-dossier-meta">
                <span>{langName}</span>
                <span aria-hidden="true">·</span>
                <span>{distanceText}</span>
                {hubPeopleK != null && hubPeopleK > 0 && <>
                  <span aria-hidden="true">·</span>
                  <span>{tr('Pop. {count}', { count: formatPopulation(tr.locale, hubPeopleK) })}</span>
                </>}
              </span>
            </div>
          </div>

          <div className="board-dossier-stats">
            <span className="board-dossier-stat">
              <Glyph name="heart" scale={1.1} />
              <span>{tr.number(profile.hearts)}</span>
            </span>
            <span className="board-dossier-stat">
              <span>▲ {tr.number(profile.karma)}</span>
            </span>
            <span className="board-dossier-stat">
              <span>{tr('{count} notes', { count: profile.postCount })}</span>
            </span>
            {profile.stuck && (
              <span className="board-dossier-stuck">
                <Glyph name="thorn" scale={1.1} />
                <span>{tr('In brambles')}</span>
              </span>
            )}
          </div>

          <div className="board-dossier-actions">
            {onSelectPlace && (
              <button
                type="button"
                className="world-button board-dossier-btn"
                onClick={() => {
                  setOpen(false)
                  onSelectPlace(profile.placeId)
                }}
              >
                <Glyph name="map" scale={1.1} />
                <span>{tr('Go to {place}', { place: profile.villageName })}</span>
              </button>
            )}
            {onFilterVillage && (
              <button
                type="button"
                className="world-button board-dossier-btn"
                onClick={() => {
                  setOpen(false)
                  onFilterVillage(profile.villageId)
                }}
              >
                <span>{tr('Posts here')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </span>
  )
}
