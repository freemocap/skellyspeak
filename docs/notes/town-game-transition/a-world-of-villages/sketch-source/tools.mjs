// What the other scripts here share: where the game's sources are, and the bundler.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
export const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../../../../..'), ui = join(root, 'ui/src').replaceAll('\\', '/')
export const alias = { '@contracts': `${ui}/generated/contracts`, '@domain': `${ui}/domain/world`, '@art': `${ui}/features/world/art`, '@globe': `${ui}/features/world/globe` }
/** esbuild comes with the game. A folder where nothing is installed can borrow it: SKETCH_MODULES is the package.json of one where it is. */
export const { build } = createRequire(process.env.SKETCH_MODULES ?? join(root, 'package.json'))('esbuild')
