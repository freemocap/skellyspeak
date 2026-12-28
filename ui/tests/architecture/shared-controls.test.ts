import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { buildGraph, isTestFile } from '../../../tools/import-graph'

const graph = buildGraph(fileURLToPath(new URL('../../../', import.meta.url)))

/// A browser sets its own slider as soon as a finger touches it, also one that only scrolls the page. `Slider` does not.
it('every slider is the shared one, which a scrolling finger does not move', () => {
  const found = graph.modules
    .filter(module => module.startsWith('ui/src/') && module !== 'ui/src/components/controls/Slider.tsx' && !isTestFile(module))
    .filter(module => /type=(?:"range"|'range'|\{\s*["'`]range)/.test(graph.sources.get(module) ?? ''))
  expect(found, 'modules with a slider of their own').toEqual([])
})
