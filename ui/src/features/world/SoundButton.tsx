import { useCallback, useRef, useState } from 'react'
import { useOverlayLayer } from '../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../components/localization/i18n'
import { useWorldSoundStore } from '../../state/settings/world-sound'
import { Glyph } from './PixelArt'
import { WorldVolumes } from './sound/WorldVolumes'

/** Everything about what is to be heard, one press away: how loud the music, the voices and the
 * sound effects are, and a switch that keeps only the voices. */
export function SoundButton() {
  const tr = useI18n()
  const muted = useWorldSoundStore(state => state.muted)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  // The button closes what it opened, so pressing it is not a press outside the panel.
  return <div className="sound-control">
    <button type="button" className="world-button icon world-sound" data-gloss-trigger="" aria-expanded={open} aria-label={tr('Volume')} title={tr('Volume')} onClick={() => setOpen(!open)}><Glyph name={muted ? 'silent' : 'voice'} /></button>
    {open && <SoundPanel onClose={close} />}
  </div>
}

function SoundPanel({ onClose }: { onClose: () => void }) {
  const tr = useI18n()
  const { muted, toggle } = useWorldSoundStore()
  const panel = useRef<HTMLDivElement>(null)
  useOverlayLayer(panel, onClose, true)
  return <div ref={panel} className="world-frame sound-panel" role="dialog" aria-label={tr('Volume')} data-muted={muted ? '' : undefined}>
    <WorldVolumes />
    <button type="button" className="world-button" onClick={toggle}><Glyph name={muted ? 'voice' : 'silent'} />{muted ? tr('Turn on music and effects') : tr('Turn off music and effects')}</button>
  </div>
}
