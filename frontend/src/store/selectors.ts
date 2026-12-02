/** Per-node decorations shown on the canvas: validation issues and run status. */
import { useShallow } from 'zustand/react/shallow'

import type { NodeIssue, NodeStatus } from '@/features/canvas/nodes/BaseNode'

import { useIssuesStore } from './issuesStore'
import { useRunStore } from './runStore'

const EMPTY: readonly NodeIssue[] = []

export function useNodeDecorations(nodeId: string): {
  status: NodeStatus
  issues: readonly NodeIssue[]
} {
  const issues = useIssuesStore(useShallow((s) => s.byNode[nodeId] ?? EMPTY))
  const status = useRunStore((s) => s.nodeStatus[nodeId] ?? 'idle')
  return { status, issues }
}
