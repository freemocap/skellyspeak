import { useLayoutEffect, useState, type RefObject } from 'react'

/** Whether the words over one of the pictures run into each other in one row. They stand in two rows then. It goes by how wide
 * they are as they are written, and by where they end up, so that they do not jump while a picture still bends. `places` says
 * where each word begins, as a part of the width of its picture. */
export function useCrowded(host: RefObject<HTMLElement | null>, places: readonly (readonly number[])[]): boolean {
  const [crowded, setCrowded] = useState(false)
  useLayoutEffect(() => {
    const element = host.current
    if (!element) return
    const measure = () => setCrowded([...element.querySelectorAll<HTMLElement>('.gym-track')].some((track, nth) => {
      const at = places[nth] ?? [], wide = track.clientWidth, words = [...track.querySelectorAll<HTMLElement>('.timed-word > :is(bdi, button)')]
      return words.some((_, word) => word > 0 && at[word - 1] * wide + words[word - 1].offsetWidth > at[word] * wide)
    }))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(measure)
    resize.observe(element)
    return () => resize.disconnect()
  }, [host, places])
  return crowded
}
