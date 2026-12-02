/**
 * State of the current execution, built only from the SSE events (§7):
 * block lighting, chat, tool trace and pending human decisions.
 */
import { create } from 'zustand'

import type { RunDetail, RunEvent } from '@/api/client'
import type { NodeStatus } from '@/features/canvas/nodes/BaseNode'

export type RunStatus =
  'idle' | 'starting' | 'running' | 'awaiting_decision' | 'completed' | 'failed' | 'cancelled'

export interface ChatMessage {
  id: string
  role: 'user' | 'agent' | 'system'
  content: string
  format: 'markdown' | 'text'
}

export interface TraceEntry {
  toolCallId: string
  tool: string
  nodeId: string | null
  args: Record<string, unknown>
  result: string | null
  durationMs: number | null
  isError: boolean
}

export interface PendingAction {
  tool_call_id: string
  tool: string
  args: Record<string, unknown>
  description: string
}

export interface RunSnapshot {
  runId: string | null
  threadId: string | null
  status: RunStatus
  lastSeq: number
  nodeStatus: Record<string, NodeStatus>
  messages: ChatMessage[]
  trace: TraceEntry[]
  pending: PendingAction[]
}

interface RunState extends RunSnapshot {
  /** A message was sent: show it, and wait for the run id. */
  begin: (message: string) => void
  /** The server accepted the run. */
  attach: (runId: string, threadId: string) => void
  /** The run could not start (invalid workflow, missing key…). */
  fail: (reason: string) => void
  applyEvent: (event: RunEvent) => void
  /** Show a past run (history) as if it had just been streamed. */
  replay: (detail: RunDetail) => void
  clearPending: () => void
  /** Forget the conversation (next message starts a new thread). */
  newConversation: () => void
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback

const idleRun = {
  runId: null,
  status: 'idle' as RunStatus,
  lastSeq: 0,
  nodeStatus: {},
  pending: [],
}

/** Pure reduction of one SSE event (shared by the live stream and the history replay). */
export function reduceEvent(s: RunSnapshot, event: RunEvent): Partial<RunSnapshot> {
  if (event.run_id !== s.runId || event.seq <= s.lastSeq) return {} // replay or stale run
  const payload = record(event.payload)
  const node = event.node_id ?? null
  const next: Partial<RunSnapshot> = { lastSeq: event.seq }
  const light = (id: string | null, status: NodeStatus) =>
    id ? { ...(next.nodeStatus ?? s.nodeStatus), [id]: status } : (next.nodeStatus ?? s.nodeStatus)

  switch (event.event) {
    case 'run_start':
      next.status = 'running'
      next.threadId = text(payload.thread_id, s.threadId ?? '')
      break
    case 'node_start':
      next.status = 'running'
      next.nodeStatus = light(node, 'running')
      break
    case 'node_end':
      next.nodeStatus = light(node, s.nodeStatus[node ?? ''] === 'error' ? 'error' : 'done')
      break
    case 'tool_call':
      next.trace = [
        ...s.trace,
        {
          toolCallId: text(payload.tool_call_id),
          tool: text(payload.tool),
          nodeId: node,
          args: record(payload.args),
          result: null,
          durationMs: null,
          isError: false,
        },
      ]
      break
    case 'tool_result': {
      const id = text(payload.tool_call_id)
      const isError = payload.is_error === true
      const done = {
        result: text(payload.result),
        durationMs: typeof payload.duration_ms === 'number' ? payload.duration_ms : null,
        isError,
      }
      next.trace = s.trace.some((t) => t.toolCallId === id)
        ? s.trace.map((t) => (t.toolCallId === id ? { ...t, ...done } : t))
        : [
            ...s.trace,
            { toolCallId: id, tool: text(payload.tool), nodeId: node, args: {}, ...done },
          ]
      if (isError) next.nodeStatus = light(node, 'error')
      break
    }
    case 'interrupt':
      next.status = 'awaiting_decision'
      next.pending = Array.isArray(payload.actions) ? (payload.actions as PendingAction[]) : []
      next.nodeStatus = light(node, 'awaiting')
      break
    case 'message':
      next.messages = [
        ...s.messages,
        {
          id: `a-${event.run_id}-${event.seq}`,
          role: 'agent',
          content: text(payload.content),
          format: payload.format === 'text' ? 'text' : 'markdown',
        },
      ]
      break
    case 'error':
      next.messages = [
        ...s.messages,
        {
          id: `e-${event.run_id}-${event.seq}`,
          role: 'system',
          content: text(payload.message, 'Erreur inconnue.'),
          format: 'text',
        },
      ]
      break
    case 'end':
      next.status = text(payload.status, 'completed') as RunStatus
      next.pending = []
      break
  }
  return next
}

export const useRunStore = create<RunState>()((set) => ({
  ...idleRun,
  threadId: null,
  messages: [],
  trace: [],

  begin: (message) => {
    set((s) => ({
      ...idleRun,
      status: 'starting',
      trace: [],
      messages: [
        ...s.messages,
        { id: `u-${Date.now()}`, role: 'user', content: message, format: 'text' },
      ],
    }))
  },

  attach: (runId, threadId) => {
    set({ runId, threadId, status: 'running', lastSeq: 0 })
  },

  fail: (reason) => {
    set((s) => ({
      status: 'failed',
      messages: [
        ...s.messages,
        { id: `s-${Date.now()}`, role: 'system', content: reason, format: 'text' },
      ],
    }))
  },

  applyEvent: (event) => {
    set((s) => reduceEvent(s, event))
  },

  replay: (detail) => {
    let state: RunSnapshot = {
      ...idleRun,
      runId: detail.run_id,
      threadId: detail.thread_id,
      status: 'running',
      trace: [],
      messages: [
        { id: `u-${detail.run_id}`, role: 'user', content: detail.message, format: 'text' },
      ],
    }
    for (const event of detail.events) state = { ...state, ...reduceEvent(state, event) }
    set({ ...state, status: detail.status as RunStatus })
  },

  clearPending: () => {
    set((s) => ({
      pending: [],
      status: s.status === 'awaiting_decision' ? 'running' : s.status,
    }))
  },

  newConversation: () => {
    set({ ...idleRun, threadId: null, messages: [], trace: [] })
  },
}))
