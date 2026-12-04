import { useReactFlow } from '@xyflow/react'

import type { ValidationIssue } from '@/api/client'
import { BLOCKS } from '@/lib/blocks'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'

const NODE_CENTER = { x: 112, y: 50 }

/** Clickable list of validation issues; a click centers and selects the faulty block. */
export function IssuesList() {
  const issues = useIssuesStore((s) => s.issues)
  const { setCenter } = useReactFlow()

  if (issues.length === 0) return null

  const focus = (issue: ValidationIssue) => {
    const { nodes, edges, selectNode } = useCanvasStore.getState()
    const nodeId = issue.node_id ?? edges.find((e) => e.id === issue.edge_id)?.source
    const node = nodes.find((n) => n.id === nodeId)
    if (!node) return
    selectNode(node.id)
    void setCenter(node.position.x + NODE_CENTER.x, node.position.y + NODE_CENTER.y, {
      zoom: 1.2,
      duration: 400,
    })
  }

  const label = (issue: ValidationIssue) => {
    if (issue.edge_id) return `Arête ${issue.edge_id}`
    const node = useCanvasStore.getState().nodes.find((n) => n.id === issue.node_id)
    return node ? `${BLOCKS[node.type].label} (${node.id})` : 'Workflow'
  }

  return (
    <section aria-label="Problèmes de validation" className="mb-4 space-y-2">
      <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
        Validation — {issues.length} problème(s)
      </h2>
      <ul className="space-y-1">
        {issues.map((issue, index) => (
          <li key={`${issue.code}-${issue.node_id ?? issue.edge_id ?? index}`}>
            <button
              type="button"
              onClick={() => {
                focus(issue)
              }}
              className={`w-full rounded-md border px-2 py-1.5 text-left text-xs hover:shadow focus:ring-2 focus:ring-brand-500/40 focus:outline-none ${
                issue.severity === 'error'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span className="block font-semibold">
                {issue.severity === 'error' ? '✗' : '⚠'} {label(issue)} · {issue.code}
              </span>
              <span className="block">{issue.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
