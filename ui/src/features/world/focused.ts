/** For the key that somebody will want next: a press on Enter is enough, and nothing is scrolled to it. */
export const focused = (key: HTMLButtonElement | null): void => key?.focus({ preventScroll: true })
