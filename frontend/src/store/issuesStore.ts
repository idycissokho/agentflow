/** Validation issues returned by the server, indexed by block (filled by the Validate button). */
import { create } from 'zustand'

import type { ValidationIssue } from '@/api/client'
import type { NodeIssue } from '@/features/canvas/nodes/BaseNode'

interface IssuesState {
  issues: ValidationIssue[]
  byNode: Record<string, NodeIssue[]>
  validatedAt: number | null
  setIssues: (issues: ValidationIssue[]) => void
  clear: () => void
}

export const useIssuesStore = create<IssuesState>()((set) => ({
  issues: [],
  byNode: {},
  validatedAt: null,
  setIssues: (issues) => {
    const byNode: Record<string, NodeIssue[]> = {}
    for (const issue of issues) {
      if (!issue.node_id) continue
      ;(byNode[issue.node_id] ??= []).push({
        code: issue.code,
        message: issue.message,
        severity: issue.severity,
      })
    }
    set({ issues, byNode, validatedAt: Date.now() })
  },
  clear: () => {
    set({ issues: [], byNode: {}, validatedAt: null })
  },
}))
