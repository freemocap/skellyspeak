// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TalkSheet } from './TalkSheet'

afterEach(() => vi.restoreAllMocks())
/** A talk whose messages begin at 150, and whose answer goes from `top` down to 850. */
function sheet(top: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return (this.classList.contains('stream') ? { top: 150, bottom: top } : { top, bottom: 850 }) as DOMRect
  })
  render(<div className="conversation-holder"><div className="stream" /><div className="composer"><TalkSheet>words</TalkSheet></div></div>)
  return document.querySelector<HTMLElement>('.talk-drop')!
}

it('opens over what was said, as high as that is at most', () => {
  const element = sheet(690)
  expect(element).not.toHaveAttribute('data-over')
  expect(element.style.maxHeight).toBe('540px')
})

it('opens over the answer where that has left too little room above it', () => {
  const element = sheet(400)
  expect(element).toHaveAttribute('data-over')
  expect(element.style.maxHeight).toBe('700px')
})
