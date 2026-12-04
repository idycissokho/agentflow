/** Which links carry a "current" right now, and in which direction (pure, tested). */
import type { Edge } from '@xyflow/react'

import type { NodeStatus } from '@/features/canvas/nodes/BaseNode'
import type { AppNode } from '@/lib/blocks'
import type { RunStatus, RunStep } from '@/store/runStore'

import type { FlowEdgeData } from './FlowEdge'

export interface RunView {
  status: RunStatus
  nodeStatus: Record<string, NodeStatus>
  steps: readonly RunStep[]
}

export function edgeFlow(
  edge: Pick<Edge, 'source' | 'target'>,
  nodes: readonly AppNode[],
  run: RunView,
): FlowEdgeData {
  const kind = (id: string) => nodes.find((n) => n.id === id)?.type
  const source = kind(edge.source)
  const target = kind(edge.target)
  const active = run.status !== 'idle'
  const current = [...run.steps].reverse().find((s) => s.state === 'running')
  const thinks = run.steps.filter((s) => s.kind === 'think')

  if (source === 'input' && target === 'agent') {
    const first = run.status === 'starting' || (thinks.length === 1 && current?.kind === 'think')
    return { flow: first ? 'forward' : null, state: active ? 'done' : null }
  }
  if (target === 'agent' && (source === 'excel_tool' || source === 'fs_tool')) {
    const tool = run.nodeStatus[edge.source]
    if (tool === 'running') return { flow: 'backward', state: null } // agent → tool
    const before = current ? run.steps[run.steps.indexOf(current) - 1] : undefined
    const returning = current?.kind === 'think' && before?.nodeId === edge.source
    return {
      flow: returning ? 'forward' : null, // result coming back to the agent
      state: tool === 'error' ? 'error' : tool === 'done' ? 'done' : null,
    }
  }
  if (source === 'agent' && target === 'output') {
    const out = run.nodeStatus[edge.target]
    return { flow: out === 'running' ? 'forward' : null, state: out === 'done' ? 'done' : null }
  }
  return { flow: null, state: null }
}
