import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const { env, platform } = process
/** Where the browsers with this protocol are installed. */
const PLACES = platform === 'win32'
  ? [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].flatMap(base => base ? [join(base, 'Microsoft/Edge/Application/msedge.exe'), join(base, 'Google/Chrome/Application/chrome.exe')] : [])
  : platform === 'darwin'
    ? ['Google Chrome', 'Microsoft Edge', 'Chromium'].map(name => `/Applications/${name}.app/Contents/MacOS/${name}`)
    : (env.PATH ?? '').split(delimiter).flatMap(folder => ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].map(name => join(folder, name)))

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms))

/** A page of its own, to be looked at. */
export interface Tab {
  /** `ratio` is how many pixels the screen has for each CSS pixel. */
  size: (width: number, height: number, touch: boolean, ratio?: number) => Promise<void>
  /** Runs a piece of code in every page from now on, before anything of its own. */
  before: (code: string) => Promise<void>
  /** Lets go of everything that nobody holds any more. */
  tidy: () => Promise<void>
  go: (url: string) => Promise<void>
  /** The value of a piece of code that runs in the page. */
  run: <T>(code: string) => Promise<T>
  /** Waits until a piece of code is true in the page, for so many seconds at most. */
  until: (code: string, what: string, seconds?: number) => Promise<void>
  sleep: (ms: number) => Promise<unknown>
  /** Throttles the browser's main-thread CPU to simulate low-end hardware (1 = normal, 4 = 4x slower). */
  throttleCpu: (rate: number) => Promise<void>
  /** Console errors and uncaught page exceptions recorded since the tab opened. */
  errors: () => readonly string[]
  picture: () => Promise<Buffer>
}

export interface Browser { tab: () => Promise<Tab>; close: () => Promise<void> }

type Answer = { result: { value: unknown }; exceptionDetails?: { text: string; exception?: { description?: string } }; data: string; targetId: string }
type Send = (method: string, params?: object) => Promise<Answer>
type EventListener = (method: string, params: Record<string, unknown>) => void

/** One line to the browser or to a page of it. */
async function line(address: string, onEvent?: EventListener): Promise<Send> {
  const socket = new WebSocket(address)
  await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed })
  let last = 0
  const waiting = new Map<number, { done: (answer: Answer) => void; failed: (error: Error) => void }>()
  socket.onmessage = event => {
    const msg = JSON.parse(String(event.data)) as { id?: number; method?: string; params?: Record<string, unknown>; result?: Answer; error?: { message: string } }
    if (msg.id === undefined) {
      if (msg.method && onEvent) onEvent(msg.method, msg.params ?? {})
      return
    }
    const call = waiting.get(msg.id)
    if (!call) return
    waiting.delete(msg.id)
    if (msg.error) call.failed(new Error(msg.error.message)); else call.done(msg.result as Answer)
  }
  return (method, params = {}) => new Promise((done, failed) => { waiting.set(++last, { done, failed }); socket.send(JSON.stringify({ id: last, method, params })) })
}

async function connect(address: string): Promise<Tab> {
  const pageErrors: string[] = []
  const send = await line(address, (method, params) => {
    if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails as { text?: string; exception?: { description?: string } } | undefined
      pageErrors.push(`exception: ${details?.exception?.description ?? details?.text ?? 'unknown'}`)
    } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      const args = (params.args as { value?: unknown; description?: string }[] | undefined) ?? []
      pageErrors.push(`console.error: ${args.map(a => a.value ?? a.description ?? '').join(' ')}`)
    }
  })
  await send('Page.enable')
  await send('Runtime.enable')
  const run = async <T>(expression: string): Promise<T> => {
    const { result, exceptionDetails: thrown } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (thrown) throw new Error(thrown.exception?.description ?? thrown.text)
    return result.value as T
  }
  return {
    run, sleep,
    before: async source => { await send('Page.addScriptToEvaluateOnNewDocument', { source }) },
    tidy: async () => { await send('HeapProfiler.enable'); await send('HeapProfiler.collectGarbage') },
    throttleCpu: async rate => { await send('Emulation.setCPUThrottlingRate', { rate }) },
    errors: () => pageErrors,
    size: async (width, height, touch, ratio = 1) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: false })
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch, ...(touch ? { maxTouchPoints: 5 } : {}) })
      await send('Emulation.setEmulatedMedia', { features: touch ? [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] : [] })
    },
    go: async url => { await send('Page.navigate', { url }); await sleep(200) },
    until: async (code, what, seconds = 20) => {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(60)) if (await run(`Boolean(${code})`).catch(() => false)) return
      throw new Error(`Waited in vain for ${what}`)
    },
    picture: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
  }
}

/** Starts an installed Chrome, Edge or Chromium without a window, with a profile of its own that goes with it. */
export async function openBrowser(extraArgs: readonly string[] = []): Promise<Browser> {
  const program = env.SPACE_BROWSER ?? PLACES.find(existsSync)
  if (!program) throw new Error('No Chrome, Edge or Chromium found. Name one in SPACE_BROWSER.')
  const profile = mkdtempSync(join(tmpdir(), 'skellyspeak-space-'))
  const child: ChildProcess = spawn(program, [
    '--headless=new', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    ...extraArgs,
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true })
  let failure: Error | null = null
  child.on('error', error => { failure = error })
  // It writes the port that it took into its profile.
  const note = join(profile, 'DevToolsActivePort')
  for (const end = Date.now() + 20_000; !existsSync(note) || !readFileSync(note, 'utf8').includes('\n'); await sleep(60)) if (failure || Date.now() > end) throw failure ?? new Error(`${program} did not start`)
  const [port, own] = readFileSync(note, 'utf8').split('\n').map(part => part.trim()), address = `ws://127.0.0.1:${port}`
  const send = await line(address + own)
  return {
    // In a window of its own: a page behind another one draws nothing, and the village would stand still.
    tab: async () => connect(`${address}/devtools/page/${(await send('Target.createTarget', { url: 'about:blank', newWindow: true })).targetId}`),
    close: async () => {
      const gone = new Promise(done => child.once('exit', done))
      // It ends its other processes itself, which would hold on to the profile a while longer.
      void send('Browser.close').catch(() => {})
      await Promise.race([gone, sleep(5000)])
      child.kill()
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    },
  }
}
