import { useCallback, useRef, useState } from 'react'
import { useOverlayLayer } from '../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../components/localization/i18n'
import { useWorldSoundStore } from '../../state/settings/world-sound'
import { Glyph } from './PixelArt'
import { WorldVolumes } from './sound/WorldVolumes'

/** Everything about what is to be heard in the world, one press away: how loud the music is,
 * how loud the rest is, and a switch that turns all of it off. */
export function SoundButton() {
  const tr = useI18n()
  const muted = useWorldSoundStore(state => state.muted)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  // The button closes what it opened, so pressing it is not a press outside the panel.
  return <div className="sound-control">
    <button type="button" className="world-button icon world-sound" data-gloss-trigger="" aria-expanded={open} aria-label={tr('Music and sounds')} title={tr('Music and sounds')} onClick={() => setOpen(!open)}><Glyph name={muted ? 'silent' : 'voice'} /></button>
    {open && <SoundPanel onClose={close} />}
  </div>
}

function SoundPanel({ onClose }: { onClose: () => void }) {
  const tr = useI18n()
  const { muted, toggle } = useWorldSoundStore()
  const panel = useRef<HTMLDivElement>(null)
  useOverlayLayer(panel, onClose, true)
  return <div ref={panel} className="world-frame sound-panel" role="dialog" aria-label={tr('Music and sounds')} data-muted={muted ? '' : undefined}>
    <WorldVolumes />
    <button type="button" className="world-button" onClick={toggle}><Glyph name={muted ? 'voice' : 'silent'} />{muted ? tr('Turn sound on') : tr('Turn sound off')}</button>
  </div>
}
