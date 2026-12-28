import { invoke } from './native'

/** The whole Earth as NASA's satellite saw it on one day (`2026-12-25`), a JPEG in base64. */
export const readClouds = (day: string) => invoke<string>('get_cloud_picture', { day })
/** Where lightning has struck in the last quarter of an hour, a PNG in base64 that is clear everywhere else. */
export const readLightning = () => invoke<string>('get_lightning_picture')
