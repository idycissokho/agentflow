import example from '../../../examples/wf-notes.json'

import type { Workflow } from '@/api/client'
import type { AppNode } from '@/lib/blocks'
import { defaultData, type BlockType } from '@/lib/blocks'

/** The demo workflow (examples/wf-notes.json), deep-copied. */
export function exampleWorkflow(): Workflow {
  return structuredClone(example) as Workflow
}

/** A canvas node with default data. */
export function node(id: string, type: BlockType): AppNode {
  return { id, type, position: { x: 0, y: 0 }, data: defaultData(type) } as AppNode
}
