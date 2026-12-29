import { useCallback, useEffect, useId, useState } from 'react'
import { InfoTip } from '../../components/controls/InfoTip'
import { Slider } from '../../components/controls/Slider'
import { SourceLink } from '../../components/controls/SourceLink'
import { useOverlayLayer } from '../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../components/localization/i18n'
import { SEEN_BY } from '../../domain/links'
import { STARS } from '../../domain/world/stars'
import { openExternalLink } from '../../platform/ipc/external-link'
import { useSkyStore, type Layer } from '../../state/world/sky'
import { useMapPane } from './map-pane'
import { Glyph } from './PixelArt'

const DAY_MS = 86_400_000
/** Everything that somebody else has seen or measured. */
type Sourced = keyof typeof SEEN_BY
const EARTH: readonly Sourced[] = ['names', 'clouds', 'lightning']
const SKY: readonly Sourced[] = ['stars', 'planets', 'constellations', 'skyNames']

/** The weather, the names and the sky, each with a switch and with who has seen it, and the clock of the globe. Without
 * `places` there is nothing on the globe that has a name. */
export function LayersButton({ places = true, away = false, onOpen }: { places?: boolean; away?: boolean; onOpen?: (open: boolean) => void }) {
  const tr = useI18n()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (away && open) setOpen(false)
  useEffect(() => { onOpen?.(open); return () => { if (open) onOpen?.(false) } }, [onOpen, open])
  return <div className="sound-control layers-control">
    <button type="button" className="world-button" data-gloss-trigger="" aria-expanded={open} onClick={() => setOpen(!open)}><Glyph name="layers" /><span>{tr('Layers')}</span></button>
    {open && <LayersPanel places={places} onClose={close} />}
  </div>
}

function LayersPanel({ places, onClose }: { places: boolean; onClose: () => void }) {
  const tr = useI18n()
  // Over the map it hangs on the left, and over the title at the end of the bar.
  const { pane, grips } = useMapPane<HTMLDivElement>({ id: 'map-layers', inner: places ? 'end' : 'start', least: { width: 300, height: 160 } })
  useOverlayLayer(pane.ref, onClose, true)
  return <div {...pane} className="world-frame sound-panel map-pane layers-panel" role="dialog" aria-label={tr('Layers')}>
    {grips}
    <div className="map-pane-body">
      <Switches
        name={tr('Earth')}
        layers={places ? EARTH : EARTH.filter(layer => layer !== 'names')}
      />
      <Switches name={tr('Sky')} layers={SKY} />
      <Clock />
    </div>
  </div>
}

function Switches({ name, layers }: { name: string; layers: readonly Sourced[] }) {
  const tr = useI18n()
  const { layers: on, moment, trouble, show } = useSkyStore()
  const names: Readonly<Record<Sourced, string>> = {
    names: tr('City names'), clouds: tr('Clouds'), lightning: tr('Lightning'),
    stars: tr('Stars'), planets: tr('Planets'), constellations: tr('Constellations'), skyNames: tr('Star names'),
  }
  return <ul className="layers-group" aria-label={name}>
    <li aria-hidden="true">{name}</li>
    {layers.map(layer => {
      // Nobody has kept where lightning struck another time: it goes out when the clock is turned.
      const shown = on[layer] && !(layer === 'lightning' && moment !== null), wrong = shown && trouble[layer as 'clouds'] !== undefined
      return <li key={layer}>
        <label><input type="checkbox" checked={shown} onChange={event => show(layer, event.target.checked)} /><span>{names[layer]}</span>{wrong && <strong aria-hidden="true">!</strong>}</label>
        <InfoTip label={tr('About: {name}', { name: names[layer] })}><About layer={layer} /></InfoTip>
      </li>
    })}
  </ul>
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

/** What is laid over the globe, one press each, with the rest beside it. */
export function GlobeSwitches({ listed, away = false, showNetwork = true, onList, onLayers }: { listed: boolean; /** One is too close to see any of it. */ away?: boolean; /** Shown on the live globe, kept off the welcome splash. */ showNetwork?: boolean; onList: () => void; /** The globe makes room for the panel. */ onLayers?: (open: boolean) => void }) {
  const tr = useI18n()
  const { layers, show } = useSkyStore()
  const turn = (layer: Layer) => () => show(layer, !layers[layer])
  return <div className="overland-switches" role="group" aria-label={tr('What the globe shows')} data-away={away ? '' : undefined} inert={away}>
    <span>
      <button type="button" className="world-button" aria-pressed={layers.languages} onClick={turn('languages')}><Glyph name="tongues" /><span>{tr('Languages')}</span></button>
      <button type="button" className="world-button icon" aria-pressed={listed} aria-label={tr('Language list')} title={tr('Language list')} onClick={onList}><Glyph name="list" /></button>
    </span>
    <button type="button" className="world-button" aria-pressed={layers.brambles} onClick={turn('brambles')}><Glyph name="thorn" /><span>{tr('Brambles')}</span></button>
    {showNetwork && <button type="button" className="world-button" aria-pressed={layers.network} onClick={turn('network')}><Glyph name="strand" /><span>{tr('SkellyNet')}</span></button>}
    <LayersButton away={away} onOpen={onLayers} />
  </div>
}
