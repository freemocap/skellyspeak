import { useI18n } from '../../components/localization/i18n'
import { useWorldSoundStore } from '../../state/settings/world-sound'

/** How loud the village's music is. It belongs to this device and is heard at once, so it
 * is not part of what the rest of this window saves. */
export function MusicVolume() {
  const tr = useI18n()
  const { music, setMusic } = useWorldSoundStore()
  return <div className="audio-volume-row audio-volume-channel">
    <label htmlFor="music-volume">{tr('Village music volume')}</label>
    <input id="music-volume" type="range" min="0" max="100" step="1" value={music} onChange={event => setMusic(Number(event.target.value))} />
    <output htmlFor="music-volume">{music}%</output>
  </div>
}
