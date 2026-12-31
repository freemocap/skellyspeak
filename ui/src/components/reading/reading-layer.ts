const has = (value: string | undefined, none = 'none') => Boolean(value && value !== none)

/** Whether CSS treats `style` as the containing block for `position: absolute` descendants. */
function isContainingBlock(style: CSSStyleDeclaration) {
  return has(style.position, 'static')
    || has(style.transform)
    || has(style.translate)
    || has(style.scale)
    || has(style.rotate)
    || has(style.perspective)
    || has(style.filter)
    || has(style.backdropFilter)
    || /(layout|paint|strict|content)/.test(style.contain ?? '')
    || /(transform|translate|scale|rotate|perspective|filter|backdrop-filter)/.test(style.willChange ?? '')
    || style.contentVisibility === 'auto'
}

/** Viewport origin of an absolute overlay's containing block, starting at `host`. */
export function readingLayerOrigin(host: Element) {
  for (let parent: Element | null = host; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent)
    if (isContainingBlock(style)) {
      const box = parent.getBoundingClientRect()
      return { left: box.left + parent.clientLeft - parent.scrollLeft, top: box.top + parent.clientTop - parent.scrollTop }
    }
  }
  return { left: -window.scrollX, top: -window.scrollY }
}
