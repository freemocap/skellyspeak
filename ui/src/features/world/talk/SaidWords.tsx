import { useEffect } from 'react'
import type { DeedView } from '../../../generated/contracts'

/** What the marked words are registered under; styles/features/world/talk.css paints them. */
const NAME = 'said-and-done'

/** Whatever is laid over or under the words of a message to help with them. */
const HELP = '[aria-hidden="true"], [popover], .trans, small, rt'

/** Every stretch of text in a message that is the message itself. */
function wordsIn(message: Element): Text[] {
  const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT, node => {
    const help = node.parentElement?.closest(HELP)
    return help && message.contains(help) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  })
  const found: Text[] = []
  while (walker.nextNode()) found.push(walker.currentNode as Text)
  return found
}

/** Where these words stand in a message, however many elements they are spread over. */
export function rangeOf(message: Element, words: string): Range | null {
  const nodes = wordsIn(message)
  const at = nodes.map(node => node.data).join('').lastIndexOf(words)
  if (at < 0 || words === '') return null
  const range = document.createRange()
  let from = 0
  let begun = false
  for (const node of nodes) {
    const to = from + node.length
    if (!begun && at < to) { range.setStart(node, at - from); begun = true }
    if (begun && at + words.length <= to) { range.setEnd(node, at + words.length - from); return range }
    from = to
  }
  return null
}

/** Marks in the learner's own messages the words that did something. The browser lays the mark over
 * the text, so the message itself stays as it is; one that cannot do that shows no mark. */
export function SaidWords({ deeds }: { deeds: readonly DeedView[] }) {
  const done = deeds.filter(({ kind }) => kind !== 'refused')
  const key = done.map(({ sequence }) => sequence).join()
  useEffect(() => {
    const marks = typeof CSS === 'undefined' ? undefined : CSS.highlights
    if (!marks || typeof Highlight === 'undefined') return
    const paint = () => {
      const ranges = done.flatMap(({ turnId, words }) => {
        const message = document.querySelector(`[data-said="${CSS.escape(turnId)}"] [data-phrase-source]`)
        return (message && rangeOf(message, words)) ?? []
      })
      marks.set(NAME, new Highlight(...ranges))
    }
    paint()
    // Its words are drawn again once they can be looked up.
    const stream = document.querySelector('.visiting .stream')
    const watch = new MutationObserver(paint)
    if (stream) watch.observe(stream, { childList: true, subtree: true, characterData: true })
    return () => { watch.disconnect(); marks.delete(NAME) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
