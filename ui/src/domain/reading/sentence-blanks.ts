const ATTACHED_CHAR = /^[\p{L}\p{M}\p{N}\p{Pc}]$/u

function previousCodePoint(text: string, index: number): string {
  const last = text.charCodeAt(index - 1)
  if (last >= 0xdc00 && last <= 0xdfff && index >= 2) {
    const lead = text.charCodeAt(index - 2)
    if (lead >= 0xd800 && lead <= 0xdbff) return text.slice(index - 2, index)
  }
  return text[index - 1]
}

function nextCodePoint(text: string, index: number): string {
  const code = text.codePointAt(index)
  return code === undefined ? '' : String.fromCodePoint(code)
}

/** Known templates allow underscore slots next to words; ordinary text requires standalone runs.
 * Keep the original text and UTF-16 offsets; surrounding scripts do not matter.
 * Avoid RegExp lookbehind so older WebKit engines (macOS 12 Monterey / Safari 15) parse cleanly. */
export function sentenceBlanks(text: string, template = false) {
  const blanks: { start: number; end: number }[] = []
  for (const match of text.matchAll(/_+/gu)) {
    const start = match.index
    const end = start + match[0].length
    if (!template) {
      if (start > 0 && ATTACHED_CHAR.test(previousCodePoint(text, start))) continue
      if (end < text.length && ATTACHED_CHAR.test(nextCodePoint(text, end))) continue
    }
    blanks.push({ start, end })
  }
  return blanks
}

export function isSentenceBlank(text: string, start: number, end: number, template = false) {
  return sentenceBlanks(text, template).some(blank => blank.start === start && blank.end === end)
}
