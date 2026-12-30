import { useCallback, useEffect, useId, useState } from 'react'
import { InfoTip } from '../../components/controls/InfoTip'
import { Slider } from '../../components/controls/Slider'
import { SourceLink } from '../../components/controls/SourceLink'
import { useOverlayLayer } from '../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../components/localization/i18n'
import { SEEN_BY } from '../../domain/links'
import { STARS } from '../../domain/world/stars'
import { openExternalLink } from '../../platform/ipc/external-link'
import { AMONG, useSkyStore, type Among, type Layer } from '../../state/world/sky'
import { useMapPane } from './map-pane'
import type { GlyphName } from './art/glyphs'
import { Glyph } from './PixelArt'
import { GAMES, gameSign, placeNames } from './town-range'

const DAY_MS = 86_400_000
/** Everything that somebody else has seen or measured. */
type Sourced = keyof typeof SEEN_BY
/** And what is the game's own. */
type Switched = Sourced | 'games'
const EARTH: readonly Switched[] = ['names', 'games', 'clouds', 'lightning']
const SKY: readonly Switched[] = ['stars', 'planets', 'constellations', 'skyNames']

/** The weather, the names and the sky, each with a switch and with who has seen it, and the clock of the globe. Without
 * `places` there is nothing on the globe that has a name, and from `near` nothing but names and signs is to be seen of all
 * that. */
export function LayersButton({ places = true, near = false, onOpen }: { places?: boolean; near?: boolean; onOpen?: (open: boolean) => void }) {
  const tr = useI18n()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  useEffect(() => { onOpen?.(open); return () => { if (open) onOpen?.(false) } }, [onOpen, open])
  return <div className="sound-control layers-control">
    <button type="button" className="world-button" data-gloss-trigger="" aria-expanded={open} aria-label={tr('Layers')} title={tr('Layers')} onClick={() => setOpen(!open)}><Glyph name="layers" /><span>{tr('Layers')}</span></button>
    {open && <LayersPanel places={places} near={near} onClose={close} />}
  </div>
}

function LayersPanel({ places, near, onClose }: { places: boolean; near: boolean; onClose: () => void }) {
  const tr = useI18n()
  // Over the map it hangs on the left, and over the title at the end of the bar.
  const { pane, grips } = useMapPane<HTMLDivElement>({ id: 'map-layers', inner: places ? 'end' : 'start', least: { width: 300, height: 160 } })
  useOverlayLayer(pane.ref, onClose, true)
  return <div {...pane} className="world-frame sound-panel map-pane layers-panel" role="dialog" aria-label={tr('Layers')}>
    {grips}
    <div className="map-pane-body">
      <Switches
        name={tr('Earth')}
        layers={EARTH.filter(layer => layer === 'names' || layer === 'games' ? places : !near)}
      />
      {!near && <><Switches name={tr('Sky')} layers={SKY} /><Clock /></>}
    </div>
  </div>
}

function Switches({ name, layers }: { name: string; layers: readonly Switched[] }) {
  const tr = useI18n()
  const { layers: on, moment, trouble, show } = useSkyStore()
  const names: Readonly<Record<Switched, string>> = {
    names: tr('City names'), games: tr('Places to play'), clouds: tr('Clouds'), lightning: tr('Lightning'),
    stars: tr('Stars'), planets: tr('Planets'), constellations: tr('Constellations'), skyNames: tr('Star names'),
  }
  return <ul className="layers-group" aria-label={name}>
    <li aria-hidden="true">{name}</li>
    {layers.map(layer => {
      // Nobody has kept where lightning struck another time: it goes out when the clock is turned.
      const shown = on[layer] && !(layer === 'lightning' && moment !== null), wrong = shown && trouble[layer as 'clouds'] !== undefined
      return <li key={layer}>
        <label><input type="checkbox" checked={shown} onChange={event => show(layer, event.target.checked)} /><span>{layer === 'games' ? <span className="game-signs" role="img" aria-label={names.games} title={names.games}>{GAMES.map(role => <Glyph key={role} name={gameSign(role)} scale={1.5} />)}</span> : names[layer]}</span>{wrong && <strong aria-hidden="true">!</strong>}</label>
        <InfoTip label={tr('About: {name}', { name: names[layer] })}>{layer === 'games' ? <Signs /> : <About layer={layer} />}</InfoTip>
      </li>
    })}
  </ul>
}

/** What each of the signs stands for. */
function Signs() {
  const names = placeNames(useI18n())
  return <span className="layers-signs">{GAMES.map(role => <span key={role}><Glyph name={gameSign(role)} />{names[role]}</span>)}</span>
}

/** What there is of it at the moment, and who has seen it. */
function About({ layer }: { layer: Sourced }) {
  const tr = useI18n()
  const { layers, weather, trouble } = useSkyStore()
  const day = (value: string) => new Intl.DateTimeFormat(tr.browserLocale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`))
  const reason = trouble[layer as 'clouds']
  const now = layer === 'stars' ? tr('{count} stars', { count: STARS.length })
    : layer === 'lightning' ? tr('Last 15 minutes. Not over Europe, Africa or India.')
      : !layers[layer] || reason ? null
        : layer === 'clouds' ? weather.clouds && day(weather.clouds.seen.day) : null
  return <span className="layers-about">
    {now && <span>{now}</span>}
    {reason && <span>{reason}</span>}
    <span>{Object.entries(SEEN_BY[layer]).map(([who, url]) => <button key={who} type="button" className="md-term" onClick={() => void openExternalLink(url)}>{who}</button>)}</span>
  </span>
}

/** Turns the globe to any moment of the year: where it is day, and what stands in the sky. */
function Clock() {
  const tr = useI18n()
  const { moment, goTo } = useSkyStore()
  const id = useId()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(timer) }, [])
  const at = new Date(moment ?? now)
  const newYear = new Date(at.getFullYear(), 0, 1)
  const daysTo = (month: number, date: number) => Math.round((new Date(at.getFullYear(), month, date).getTime() - newYear.getTime()) / DAY_MS)
  const date = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tr.browserLocale, options).format(at)
  return <div className="layers-clock">
    <output htmlFor={`${id}-time`}>{date({ hour: 'numeric', minute: '2-digit' })}</output>
    <Slider id={`${id}-time`} aria-label={tr('Time of day')} min={0} max={1439} step={5} value={at.getHours() * 60 + at.getMinutes()} onTurn={minute => goTo(new Date(at.getFullYear(), at.getMonth(), at.getDate(), 0, minute).getTime())} />
    <output htmlFor={`${id}-day`}>{date({ day: 'numeric', month: 'short' })}</output>
    <Slider id={`${id}-day`} aria-label={tr('Day of the year')} min={0} max={daysTo(11, 31)} value={daysTo(at.getMonth(), at.getDate())} onTurn={day => goTo(new Date(at.getFullYear(), 0, 1 + day, at.getHours(), at.getMinutes()).getTime())} />
    <div className="one-row">
      <button type="button" className="world-button" disabled={moment === null} onClick={() => goTo(null)}>{tr('Right now')}</button>
      <SourceLink path="ui/src/domain/world" />
    </div>
  </div>
}

/** Which languages a map of them shows. */
export function AmongKeys() {
  const tr = useI18n()
  const { among, choose } = useSkyStore()
  const names: Readonly<Record<Among, string>> = { mine: tr('Mine'), supported: tr('Supported'), all: tr('All') }
  return <div className="among-keys" role="group" aria-label={tr('Languages shown')}>
    {AMONG.map(one => <button key={one} type="button" className="world-button" aria-pressed={among === one} onClick={() => choose(one)}>{names[one]}</button>)}
  </div>
}

/** What is laid over the globe, one press each. A switch says whether it is to be seen, and nothing else does; beside it is
 * the list of what that is. */
export function GlobeSwitches({ near = false, listed, net = false, onList, onHubs, onLayers }: {
  /** One is too close to see where which language is spoken. */
  near?: boolean
  /** The list of languages is open. */
  listed: boolean
  onList: () => void
  /** There are towns on SkellyNet. While there are none, there is nothing to switch on. */
  net?: boolean
  /** Opens the list of them. */
  onHubs?: () => void
  onLayers?: (open: boolean) => void
}) {
  const tr = useI18n()
  const { layers, show } = useSkyStore()
  const key = (layer: Layer, glyph: GlyphName, name: string) => <button type="button" className="world-button" aria-pressed={layers[layer]} onClick={() => show(layer, !layers[layer])}><Glyph name={glyph} /><span>{name}</span></button>
  return <div className="overland-switches" role="group" aria-label={tr('What the globe shows')}>
    <span data-away={near ? '' : undefined} inert={near}>
      {key('languages', 'tongues', tr('Languages'))}
      <button type="button" className="world-button icon" aria-pressed={listed} aria-label={tr('Language list')} title={tr('Language list')} onClick={onList}><Glyph name="list" /></button>
    </span>
    {key('brambles', 'thorn', tr('Brambles'))}
    {net && <span>
      {key('network', 'strand', tr('SkellyNet'))}
      {onHubs && <button type="button" className="world-button icon" aria-label={tr('SkellyNet hubs')} title={tr('SkellyNet hubs')} onClick={onHubs}><Glyph name="list" /></button>}
    </span>}
    <LayersButton near={near} onOpen={onLayers} />
  </div>
}
