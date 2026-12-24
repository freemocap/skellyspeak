/** Windows numbers a microphone again each time it comes back on another port: "Microphone
 * (Yeti X)" returns as "Microphone (2- Yeti X)". Recording reads names the same way, in
 * `native/src/speech/recording/audio.rs`. */
const withoutPortNumber = (name: string): string => name.replace(/^([^(]*\()\d+- /, '$1')

/** The connected microphone a saved choice means: the one called exactly that, or the only
 * one that differs from it by nothing but such a number. Between two alike it does not guess. */
export function connectedAs<Device extends { id: string }>(saved: string, connected: readonly Device[]): Device | undefined {
  const exact = connected.find(device => device.id === saved)
  if (exact) return exact
  const alike = connected.filter(device => withoutPortNumber(device.id) === withoutPortNumber(saved))
  return alike.length === 1 ? alike[0] : undefined
}
