import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface Row { top: number; bottom: number }

/** The rows that these lie in. One that is lower than its neighbors stands in the middle of its row. */
export function rowsOf(boxes: readonly Row[]): Row[] {
  const rows: Row[] = []
  for (const { top, bottom } of [...boxes].sort((a, b) => a.top - b.top)) {
    const row = rows.at(-1)
    if (row && top < (row.top + row.bottom) / 2) row.bottom = Math.max(row.bottom, bottom)
    else rows.push({ top, bottom })
  }
  return rows
}

/** Where the last row ends that has room in so many pixels. The first is always there. */
export const lastWhole = (rows: readonly Row[], most: number): number => rows.filter(({ bottom }) => bottom <= most).at(-1)?.bottom ?? rows[0]?.bottom ?? 0

/** How much has to come after the last row, so that a list of this length can be scrolled to where a row begins and no
 * farther: each of them then stands at the top as the first one does. Nobody scrolls to what is left after the last. */
export function afterLast(rows: readonly Row[], long: number, view: number): number {
  if (long <= view + 1 || (rows.at(-1)?.bottom ?? 0) <= view) return 0
  const lead = rows[0]?.top ?? 0, first = rows.find(({ top }) => long - (top - lead) <= view)
  return first ? view - (long - (first.top - lead)) : 0
}

/** What stands out around things that lie in a list: an outline or a shadow, in CSS pixels. */
const RIM = 3

/** Shows only whole rows of a list that scrolls: what would be cut through at its edge is not to be seen until all of it
 * has room. A row that is higher than all of the list is there as far as it goes. As long as its styles bound its height,
 * the list is as high as the rows that fit into that. `items` are what lies in the rows, and `groups` hold some of them and
 * are gone while none of theirs is there. The list gets `data-more` while something is still to come below, and whatever is
 * out of sight `data-cut` (styles/components/rows.css). When `shown` changes, such as what stands with every word, that is
 * seen to before it is drawn, and otherwise right after. */
export function useWholeRows(list: RefObject<HTMLElement | null>, items: string, { groups, shown = '' }: { groups?: string; shown?: string } = {}) {
  const again = useRef<() => void>(undefined)
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    let all: (Row & { node: HTMLElement })[] = [], long = 0, after = 0, frame = 0
    const see = () => {
      // At its end nothing is cut off below, whatever became of the fractions.
      const from = element.scrollTop - 1, end = element.scrollTop + element.clientHeight, to = end >= long - 1 ? Infinity : end
      for (const { node, top, bottom } of all) node.toggleAttribute('data-cut', (top < from || bottom > to) && bottom - top <= element.clientHeight)
      if (groups) for (const group of element.querySelectorAll(groups)) group.toggleAttribute('data-cut', !group.querySelector(`:is(${items}):not([data-cut])`))
      element.toggleAttribute('data-more', all.some(({ bottom }) => bottom > to))
    }
    /** Without any glide or scrolling that is under way, and whether or not the list is what its parts are placed by. */
    const within = (node: HTMLElement) => node.offsetTop - (node.offsetParent === element ? 0 : element.offsetTop + element.clientTop)
    const lay = () => {
      const boxes = [...element.querySelectorAll<HTMLElement>(items)].map(node => ({ node, top: within(node), bottom: within(node) + node.offsetHeight })), rows = rowsOf(boxes)
      all = boxes.map(({ node, top, bottom }) => ({ node, ...rows.find(row => row.top <= top && row.bottom >= bottom) ?? { top, bottom } }))
      const { maxHeight, borderTopWidth, borderBottomWidth } = getComputedStyle(element), most = parseFloat(maxHeight), edges = parseFloat(borderTopWidth) + parseFloat(borderBottomWidth)
      // Where its parts end. How far it can be scrolled also depends on the room that is kept below them.
      long = Math.max(0, ...([...element.children] as HTMLElement[]).map(part => within(part) + part.offsetHeight))
      const bound = most > 0 && long + edges > most + 1
      const height = bound ? Math.ceil(lastWhole(rows, most - edges - RIM) + RIM + edges) : null
      return { height: height === null ? '' : `${height}px`, lead: rows[0]?.top ?? 0, after: afterLast(rows, long, height === null ? element.clientHeight : height - edges) }
    }
    const fit = () => {
      const now = lay(), { style } = element
      if (style.height !== now.height) style.height = now.height
      if (Math.abs(now.after - after) > 0.5) { after = now.after; style.paddingBottom = after ? `${after}px` : '' }
      if (style.scrollPaddingTop !== `${now.lead}px`) style.scrollPaddingTop = `${now.lead}px`
      see()
    }
    again.current = fit
    fit()
    // Its own size changes in the next frame, because whoever is told about sizes may not change them right away.
    const sizes = new ResizeObserver(() => { lay(); see(); cancelAnimationFrame(frame); frame = requestAnimationFrame(fit) })
    const watched = new Set<Element>()
    const watch = () => {
      const now = new Set(element.querySelectorAll(items))
      for (const node of watched) if (!now.has(node)) { sizes.unobserve(node); watched.delete(node) }
      for (const node of now) if (!watched.has(node)) { sizes.observe(node); watched.add(node) }
    }
    // How high it may be depends on what holds it, and that changes without its own height being another one.
    for (let holder: Element | null = element; holder; holder = holder.parentElement) sizes.observe(holder)
    watch()
    const parts = new MutationObserver(() => { fit(); watch() })
    parts.observe(element, { childList: true, subtree: true })
    element.addEventListener('scroll', see, { passive: true })
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); parts.disconnect(); element.removeEventListener('scroll', see) }
  }, [list, items, groups])
  useLayoutEffect(() => { again.current?.() }, [shown])
}

/** Whether something has less room than so many pixels. */
export function useNarrow(place: RefObject<HTMLElement | null>, least: number): boolean {
  const [narrow, setNarrow] = useState(false)
  useLayoutEffect(() => {
    const element = place.current
    if (!element) return
    const look = () => { if (element.clientWidth > 0) setNarrow(element.clientWidth < least) }
    look()
    const watch = new ResizeObserver(look)
    watch.observe(element)
    return () => watch.disconnect()
  }, [place, least])
  return narrow
}
