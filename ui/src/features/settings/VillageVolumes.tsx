import { useI18n } from '../../components/localization/i18n'
import { useWorldSoundStore } from '../../state/settings/world-sound'

/** How loud the village is. It belongs to this device and is heard at once, so it is not part
 * of what the rest of this window saves. The village has the same two sliders. */
export function VillageVolumes() {
  const tr = useI18n()
  const { music, sounds, setMusic, setSounds } = useWorldSoundStore()
  return <>{([['village-music', tr('Village music volume'), music, setMusic], ['village-sounds', tr('Village sounds volume'), sounds, setSounds]] as const).map(([id, label, value, set]) =>
    <div key={id} className="audio-volume-row audio-volume-channel">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min="0" max="100" step="1" value={value} onChange={event => set(Number(event.target.value))} />
      <output htmlFor={id}>{value}%</output>
    </div>)}</>
}
