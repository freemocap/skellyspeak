import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { Features } from 'lightningcss'

/** The oldest engines the app installs on: iOS 15 / macOS 12 Monterey WKWebView
 *  (Safari 15), and the first Chrome with `color-mix()`. Both JS and CSS target
 *  this baseline so older WebKit never fails to parse the bundle. */
export const target = ['chrome111', 'safari15']
export const cssTarget = target
/** What it must leave as written even so. It would turn `:dir(rtl)` and logical
 *  sides into lists of languages, and right-to-left text that carries no
 *  language would lose its layout. */
export const css = { lightningcss: { exclude: Features.Selectors | Features.LogicalProperties | Features.LightDark } }

// Tauri expects a fixed dev port; failure to bind aborts `tauri dev`.
// TAURI_DEV_HOST is set by `tauri android dev` so the device can reach
// the dev server over the LAN — bind to it when present. Otherwise bind the
// exact address of `build.devUrl` in tauri.conf.json: "localhost" resolves to
// IPv6 ::1 on Windows, where `tauri dev` waits on 127.0.0.1 forever.
export default defineConfig({
  plugins: [react()],
  css,
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: process.env.TAURI_DEV_HOST || '127.0.0.1',
    watch: {
      // These directories do not feed the frontend bundle. Ignoring them
      // prevents unrelated builds from reloading the active webview.
      // Atomic writers publish through a private staging directory placed beside
      // the destination (`.<name>.<pid>.<uuid>.tmpdir/<name>.tmp`), so an edit
      // briefly exposes those paths inside the source tree. Watching a staging
      // file that is still locked, and is then renamed away, makes `fs.watch`
      // fail with EBUSY; that error has no listener on the watcher, so it ends
      // the dev server and aborts `tauri dev`.
      ignored: [
        '**/docs/docs-site/**',
        '**/old/**',
        '**/native/target/**',
        '**/native/gen/**',
        '**/.build-artifacts/**',
        '**/.local/**',
        '**/*.tmpdir',
        '**/*.tmpdir/**',
        '**/*.tmp',
      ],
    },
  },
  build: {
    target,
    cssTarget,
  },
  test: {
    // `old/` is an archive of earlier incarnations kept for reference only;
    // its test files are not part of this app. `tools/` and
    // `docs/docs-site/` are separate projects with their own commands
    // (`npm run logs:test`, `npm run docs:test`); excluding them here keeps
    // this suite to the app, so a missing install in another project cannot
    // fail it.
    exclude: ['**/node_modules/**', '**/dist/**', 'old/**', 'tools/**', 'docs/docs-site/**'],
    // Pure-function tests need no DOM; component tests do. Per-file
    // environments keep the fast majority fast — opt in with
    // `// @vitest-environment jsdom` at the top of a component test.
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
  },
})
