import lightning from './lightning.txt?raw'

/** What NOAA's nowCOAST gave for the quarter of an hour before 18:00 on 26 December 2026, as the core passes it on. */
export const lightningPicture = (): string => lightning.trim()
