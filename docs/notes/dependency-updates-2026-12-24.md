# Dependency updates, 2026-12-24

Implemented: the 19 Dependabot requests opened on 2026-09-08, redone on the
current files. Their branches were three months old, and seven of them named
folders that no longer exist. Seventeen are done;
two stay where they are, with the reason below.

| Request | Library | Now |
|---|---|---|
| 10, 13 | `base64` in the updater check and in `native/` | 0.23.1 |
| 11 | `schemars` | 1.2.3 |
| 12 | `android-actions/setup-android` | v4.0.4 |
| 14, 28 | `typescript` in the docs site, the root and `ui/` | 7.1.2 |
| 15, 24 | `anyio`, `google-cloud-firestore` | 4.16.0, 2.34.3 |
| 16 | `jni` | stays at 0.21 |
| 17, 20 | `actions/deploy-pages`, `actions/checkout` | v5.0.1, v7.0.1 |
| 18 | `jsdom` | 31.3.0 |
| 19 | `@mermaid-js/layout-elk` | stays at 0.1.9 |
| 21 | `cpal` | 0.18.2 |
| 22, 25 | `google-github-actions/setup-gcloud`, `auth` | v3.0.1, v3.1.0 |
| 23, 27 | `vite`, `@vitejs/plugin-react` | 8.4.6, 6.4.0 |
| 26 | `@tauri-apps/plugin-log` | removed, nothing used it |

`vitest` moved to 4.1.12 as well, and the docs site took the security fixes that
need no breaking change. `npm audit` lists nothing for the app any more.

## What stays, and why

- **`jni` 0.21.** Tauri, Tao, Wry and the Android key store all use it. Moving
  only our one function would put a second copy into the app and change how
  sign-in data is opened, for no gain. It moves when they do.
- **`@mermaid-js/layout-elk` 0.1.** Docusaurus 3.10 accepts no other version, and
  its build fails without the package, although no page contains a diagram.

## What the new versions would have broken

- **Right-to-left text.** Vite 8 minifies styles with Lightning CSS. Left to
  itself it rewrites `:dir(rtl)` as a list of languages for old browsers, so text
  written right to left without a language on it loses its layout.
  `ui/vite.config.ts` excludes that and names the oldest engines the app installs
  on. `ui/tests/architecture/built-styles.test.ts` builds small sheets and checks
  the result. As a side effect WebKit now gets the `-webkit-user-select` it needs.
- **Recording.** `cpal` 0.18 also reports what it used to hide: a lost moment of
  sound, a new default microphone, a refused thread priority. Three of eight
  microphones on the test computer did so in their first second, and the recorder
  took every report for the end of the recording. It now logs these and goes on.
- **Microphone names on Linux.** The new names repeat for one sound card, so the
  recorder uses the entry's id there. That is what the old names were, and saved
  settings keep working.
- **Sound formats.** Default formats now include 24-bit and 32-bit integers. The
  recorder accepts every format except DSD.
- **Tools that read code.** TypeScript 7 has a new interface for that.
  `tools/read-source.ts` is the one place that uses it. The companion package with
  the old interface was tried and dropped: npm lets its `tsc` replace the new one.
- **Type packages** are only used when they are named: `--types node`, or `types`
  in a `tsconfig.json`.
- **Bundling in tools.** `esbuild` used to come along with Vite. The benchmark
  reports and the admin page need it, so it is a dependency of its own.
- **Content schemas** are written as draft 7 on purpose; `schemars` 1 would switch
  to a newer form that YAML editors only partly understand.

## Verification

On Windows, on the final state:

- Interface: 2,911 tests, twice in a row, and the production build. The whole
  type check takes 1.3 s instead of 16 s, the build 0.6 s instead of 4 s.
- Native: 1,062 tests passed, 5 ignored, plus formatting, Clippy, contracts and
  content checks. Content validates against the new schemas; only the template for
  new languages does not, because its placeholders are not valid ids.
- Server: 616 passed, 8 skipped for want of a Firestore emulator.
- Docs site: types, tests, links and build.
- Tools: every check in `package.json` that a change here touches. The complexity
  report and the translation audit give byte for byte what they gave before.
- Styles: 3,779 selectors of the old and the new production stylesheet compared in
  a browser, and the used values of all elements on 25 preview pages. Only
  spellings differ.
- The real app, in an isolated copy: a Spanish and an Arabic village at seven
  window sizes, and all eight microphones of the computer.
- Android: an ARM64 app was built. No phone was connected to install it.
- Clean installs from both lock files.

Not verified here: Linux and Mac builds, the iPhone build, the five GitHub actions
and the server against Firestore. The recorder was compiled for both kinds of Mac
on its own. GitHub runs the rest except a desktop build for the Mac, which only a
release makes.

Open: `npm audit` still lists 49 findings in the build tools of the docs site.
They need a newer Docusaurus. Nine of the preview pages in `ui/tools/` were already
broken before this, by imports and data that have moved.
