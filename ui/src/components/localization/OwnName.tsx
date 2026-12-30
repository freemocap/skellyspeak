/** A name as it is written where it comes from: of somebody, of a place or of a language. It is the same in every language, so there is
 * nothing to look up in it, and among the words around it it keeps its letters and its direction. Words that somebody learns are
 * never put in here: they open (components/reading), and ui/tools/check-target-text.ts sees to that. */
export function OwnName({ lang, dir, className, children }: { lang?: string; dir?: string; className?: string; children: string }) {
  return <span className={className} lang={lang} dir={dir}>{children}</span>
}
