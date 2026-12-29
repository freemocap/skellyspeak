/** Sixteen bits for every sample, as text. Written out as numbers they would take three times as much. */
export function pcmText(samples: Float32Array): string {
  const values = new Int16Array(samples.length)
  for (let nth = 0; nth < samples.length; nth += 1) {
    const sample = Math.max(-1, Math.min(1, samples[nth]!))
    values[nth] = Math.round(sample * (sample < 0 ? 32768 : 32767))
  }
  const bytes = new Uint8Array(values.buffer)
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return btoa(text)
}
