import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { closedText, closedTexts } from './check-target-text.ts'

const found = (text: string, problem = 'flat') => closedText('View.tsx', text).filter(fault => fault.problem === problem).map(fault => fault.text)

test('text that is drawn by the element that says its language is flat', () => {
  assert.deepEqual(found('const a = <strong lang={language.tag} dir="auto">{word.text}</strong>'), ['word.text'])
  assert.deepEqual(found('const a = <p lang={tag}>{"«" + said + "»"}</p>'), ['"«" + said + "»"'])
  assert.deepEqual(found('const a = <p lang={tag}>{`«${said}»`}</p>'), ['`«${said}»`'])
  assert.deepEqual(closedText('View.tsx', 'const a = <div>\n  <b lang={tag}>{word}</b>\n</div>'), [{ file: 'View.tsx', line: 2, text: 'word', problem: 'flat' }])
})

test('it is found wherever it comes from: a choice, a list, an element in the middle', () => {
  assert.deepEqual(found('const a = <b lang={tag}>{open ? said.back : tr("Say it")}</b>'), ['said.back'])
  assert.deepEqual(found('const a = <b lang={tag}>{words && (word ?? "♥")}</b>'), ['word'])
  assert.deepEqual(found('const a = <b lang={tag}><bdi dir="rtl"><i />{greeting.text}</bdi></b>'), ['greeting.text'])
  assert.deepEqual(found('const a = <ul lang={tag}>{words.map(word => <li key={word}>{word}</li>)}</ul>'), ['word'])
  assert.deepEqual(found('const a = <ul lang={tag}>{words.map(word => { const one = trim(word); return <li>{one}</li> })}</ul>'), ['one'])
  assert.deepEqual(found('const a = <b lang={tag}><Tip>{word}</Tip></b>'), ['word'])
})

test('a language that is spread over an element counts like one that is written on it', () => {
  assert.deepEqual(found('const speech = { lang: language.tag, dir }; const a = <b {...speech}>{word}</b>'), ['word'])
  assert.deepEqual(found('const a = <b {...home ? { dir: "auto" } : { lang, dir }}>{word}</b>'), ['word'])
  assert.deepEqual(found('function Said({ text, speech }: { text: string; speech: { lang: string; dir: string } }) { return <b {...speech}>{text}</b> }'), ['text'])
  assert.deepEqual(found('const a = <button {...pressed(target)}>{word}</button>'), [])
})

test('the components for a language are what it takes, whatever stands around them', () => {
  assert.deepEqual(found('const a = <q lang={tag}><TargetText text={text} /></q>'), [])
  assert.deepEqual(found('const a = <q lang={tag}>{open ? <TargetText text={text} /> : null}{children}</q>'), [])
  assert.deepEqual(found('const a = <LineToSay text={text} lang={tag} />'), [])
})

test('what is no text to learn says so', () => {
  assert.deepEqual(found('const a = <h2><OwnName lang={tag}>{person.name}</OwnName></h2>'), [])
  assert.deepEqual(found('const a = <p lang={tag}><OwnName lang={other}>{person.name}</OwnName></p>'), [])
  assert.deepEqual(found('const a = <p lang={tr.browserLocale}>{goal.meaning}</p>'), [])
  assert.deepEqual(found('const a = <p lang="en">{told}</p>'), [])
  assert.deepEqual(found('const a = <span aria-hidden="true"><i lang={tag}>{letter}</i></span>'), [])
  assert.deepEqual(found('const a = <span aria-hidden={open} lang={tag}>{letter}</span>'), ['letter'])
  assert.deepEqual(found('const a = <select><option lang={tag}>{name}</option></select>'), [])
  assert.deepEqual(found('const a = <input lang={tag} value={text} />'), [])
  assert.deepEqual(found('const a = <p>{text}</p>'), [])
})

test('a <bdi> is there for another language, unless what it draws is called a meaning or how something is read', () => {
  assert.deepEqual(found('const a = <button><bdi>{item.phrase}</bdi></button>'), ['item.phrase'])
  assert.deepEqual(found('const a = <bdi dir="ltr">{greeting.romanized}</bdi>'), [])
  assert.deepEqual(found('const a = <bdi>{userTranslation}</bdi>'), [])
  assert.deepEqual(found('const a = <bdi>{tr.date(day)}</bdi>'), [])
  assert.deepEqual(found("const a = <p>\n  {/* The learner's own words. */}\n  <bdi>{topic.text}</bdi>\n</p>"), [])
  // Where a language is named it is one to learn, and nobody has a reason to draw that flat.
  assert.deepEqual(found("const a = <p>\n  {/* The learner's own words. */}\n  <bdi lang={tag}>{topic.text}</bdi>\n</p>"), ['topic.text'])
})

const CONTRACTS = `
export type Line = { text: string, meaning: string, };
export type Told = { by: string, said: string, words: Array<string>, };
export type Hall = { words: number, };`
const LIB = 'interface Array<T> { [nth: number]: T; map<U>(made: (one: T) => U): U[]; join(between: string): string } interface String { trim(): string } interface Boolean {} interface Number {} interface Function {} interface Object {} interface IArguments {} interface RegExp {} declare namespace JSX { interface Element { key: string } interface IntrinsicElements { [name: string]: any } }'

/** What is found in a program of its own, which has contracts like the real one. */
function foundWithTypes(view: string): string[] {
  const root = mkdtempSync(join(tmpdir(), 'skellyspeak-words-')).replaceAll('\\', '/')
  const files = { 'ui/tsconfig.json': JSON.stringify({ compilerOptions: { noLib: true, jsx: 'preserve', strict: true, module: 'esnext', moduleResolution: 'bundler', types: [] }, include: ['src'] }), 'ui/src/lib.d.ts': LIB, 'ui/src/generated/contracts.ts': CONTRACTS, 'ui/src/View.tsx': `import type { Hall, Line, Told } from './generated/contracts'\n${view}` }
  try {
    for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text) }
    return closedTexts(root, 'ui/tsconfig.json', ['ui/src/View.tsx']).map(({ text }) => text)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

test('a line from the core is found wherever it is drawn by itself, whatever it is called by then', () => {
  assert.deepEqual(foundWithTypes('export const A = ({ line }: { line: Line }) => <p>{line.text}</p>'), ['line.text'])
  assert.deepEqual(foundWithTypes('export const A = ({ text }: Line) => <p><b>{text}</b></p>'), ['text'])
  assert.deepEqual(foundWithTypes('export const A = ({ told: { said: words } }: { told: Told }) => <q>{words.trim()}</q>'), ['words.trim()'])
  assert.deepEqual(foundWithTypes('const quote = (text: string) => `«${text}»`\nexport const A = ({ told }: { told: Told }) => <q>{quote(told.said)}</q>'), ['quote(told.said)'])
  assert.deepEqual(foundWithTypes('export const A = ({ told, open }: { told: Told; open: boolean }) => { const shown = open ? told.said : ""; return <q>{open && <i>{shown}</i>}</q> }'), ['shown'])
  assert.deepEqual(foundWithTypes('export const A = ({ told }: { told: Told }) => <q>{told.words.join(" ")}</q>'), ['told.words.join(" ")'])
  // What has been said is that in every type.
  assert.deepEqual(foundWithTypes('interface Mark { said: string }\nexport const A = ({ mark }: { mark: Mark }) => <q>{mark.said}</q>'), ['mark.said'])
})

test('what only looks like one is left alone', () => {
  assert.deepEqual(foundWithTypes('interface Step { text: string }\nexport const A = ({ step }: { step: Step }) => <p>{step.text}</p>'), [])
  assert.deepEqual(foundWithTypes('export const A = ({ hall, line, told }: { hall: Hall; line: Line; told: Told }) => <p>{hall.words}{line.meaning}{told.by}</p>'), [])
  assert.deepEqual(foundWithTypes('declare function TargetText(of: { text: string }): JSX.Element\nexport const A = ({ line }: Record_) => <p lang="es"><TargetText text={line.text} /></p>\ntype Record_ = { line: Line }'), [])
  assert.deepEqual(foundWithTypes('export const A = ({ line, tag }: { line: Line; tag: string }) => { const drawn = [line].map(one => <b key={tag}>{one.meaning}</b>); return <p lang={tag}>{drawn}</p> }'), [])
  assert.deepEqual(foundWithTypes('export const A = ({ line }: { line: Line }) => <div><pre>{line.text}</pre><i aria-hidden="true">{line.text}</i></div>'), [])
  assert.deepEqual(foundWithTypes('export const A = ({ line }: { line: Line }) => <p>\n  {/* It is about the language, in English. */}\n  {line.text}\n</p>'), [])
})

test('words that do not open need their reason beside them', () => {
  const shut = (text: string) => found(text, 'shut')
  assert.deepEqual(shut('const a = <TargetText text={text} interactive={false} />'), ['interactive={false}'])
  assert.deepEqual(shut('const a = <TargetText text={text} interactive={false} /> // On a key.'), [])
  assert.deepEqual(shut('const a = <button>\n  {/* All of it is one key. */}\n  <TargetText text={text} interactive={false} />\n</button>'), [])
  assert.deepEqual(shut('// All of it is one key.\nconst b = 1\nconst a = <TargetText text={text} interactive={false} />'), ['interactive={false}'])
  assert.deepEqual(shut('const a = <TargetText text="http://a.example" interactive={false} />'), ['interactive={false}'])
  assert.deepEqual(shut('const a = <TargetText text={text} interactive={open} />'), [])
})
