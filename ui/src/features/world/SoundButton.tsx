import { useI18n } from '../../components/localization/i18n'
import { useWorldSoundStore } from '../../state/settings/world-sound'
import { Glyph } from './PixelArt'

/** Turns everything to be heard in the world off, and on again. How loud each part is, is
 * set with the app's other volumes. */
export function SoundButton() {
  const tr = useI18n()
  const { muted, toggle } = useWorldSoundStore()
  return <button type="button" className="world-button icon world-sound" aria-pressed={!muted} aria-label={tr('Music and sounds')} title={muted ? tr('Turn sound on') : tr('Turn sound off')} onClick={toggle}><Glyph name={muted ? 'silent' : 'voice'} /></button>
}
