/**
 * State of the current execution, built only from the SSE events (§7):
 * block lighting, chat, tool trace and pending human decisions.
 */
import { create } from 'zustand'

import type { RunDetail, RunEvent } from '@/api/client'
import type { NodeStatus } from '@/features/canvas/nodes/BaseNode'

import { useCanvasStore } from './canvasStore'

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

export type StepState = 'queued' | 'running' | 'waiting' | 'done' | 'error'

/** One line of the processing chain shown under the canvas. */
export interface RunStep {
  id: string
  label: string
  state: StepState
  nodeId: string | null
  kind: 'message' | 'think' | 'tool' | 'answer' | 'end'
}

/** Canvas block type of a node id (the reducer uses it to name the steps). */
export type KindOf = (nodeId: string | null) => string | undefined

const TOOL_LABELS: Record<string, (a: Record<string, unknown>) => string> = {
  excel_lister_feuilles: (a) => `Excel · lister les feuilles de ${str(a.fichier)}`,
  excel_lire_plage: (a) => `Excel · lire « ${str(a.feuille)} » ${str(a.plage)}`,
  excel_ecrire_cellules: (a) =>
    a.feuille ? `Excel · écrire dans « ${str(a.feuille)} »` : 'Excel · écrire des cellules',
  excel_ajouter_feuille: (a) => `Excel · ajouter la feuille « ${str(a.nom)} »`,
  excel_creer_classeur: (a) => `Excel · créer ${str(a.fichier)}`,
  fs_lister: (a) => `Fichiers · lister ${str(a.dossier ?? '.')}`,
  fs_lire_texte: (a) => `Fichiers · lire ${str(a.fichier)}`,
  fs_ecrire_texte: (a) => `Fichiers · écrire ${str(a.fichier)}`,
  fs_creer_dossier: (a) => `Fichiers · créer le dossier ${str(a.dossier)}`,
  fs_deplacer: (a) => `Fichiers · déplacer ${str(a.source)} → ${str(a.destination)}`,
  fs_supprimer: (a) => `Fichiers · supprimer ${str(a.fichier)}`,
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : value === undefined ? '' : JSON.stringify(value)
}

/** Human label of a tool call ("Excel · lire « Infos » A1:C9"). */
export function toolLabel(tool: string, args: Record<string, unknown>): string {
  return TOOL_LABELS[tool]?.(args) ?? tool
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
  steps: RunStep[]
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
  steps: [] as RunStep[],
}

const MESSAGE_STEP: RunStep = {
  id: 'message',
  label: 'Message reçu',
  state: 'done',
  nodeId: null,
  kind: 'message',
}

/** Block type of a canvas node, read from the canvas store. */
const canvasKind: KindOf = (nodeId) =>
  useCanvasStore.getState().nodes.find((n) => n.id === nodeId)?.type

/** Pure reduction of one SSE event (shared by the live stream and the history replay). */
const setStep = (steps: RunStep[], match: (s: RunStep) => boolean, state: StepState) => {
  let index = -1
  steps.forEach((step, i) => {
    if (match(step)) index = i
  })
  return index < 0 ? steps : steps.map((step, i) => (i === index ? { ...step, state } : step))
}

/** Processing-chain steps for one event (pure). */
function reduceSteps(steps: RunStep[], event: RunEvent, kindOf: KindOf): RunStep[] {
  const payload = record(event.payload)
  const node = event.node_id ?? null
  const kind = kindOf(node)
  switch (event.event) {
    case 'node_start':
      if (kind === 'agent') {
        return [
          ...steps,
          {
            id: `think-${event.seq}`,
            label: "L'agent réfléchit",
            state: 'running',
            nodeId: node,
            kind: 'think',
          },
        ]
      }
      if (kind === 'output') {
        return [
          ...steps,
          {
            id: 'answer',
            label: 'Réponse rédigée',
            state: 'running',
            nodeId: node,
            kind: 'answer',
          },
        ]
      }
      return setStep(
        steps,
        (st) => st.nodeId === node && (st.state === 'queued' || st.state === 'waiting'),
        'running',
      )
    case 'node_end':
      return kind === 'agent' || kind === 'output'
        ? setStep(steps, (st) => st.nodeId === node && st.state === 'running', 'done')
        : steps
    case 'tool_call':
      return [
        ...steps,
        {
          id: text(payload.tool_call_id),
          label: toolLabel(text(payload.tool), record(payload.args)),
          state: 'queued',
          nodeId: node,
          kind: 'tool',
        },
      ]
    case 'interrupt': {
      const ids = new Set(
        (Array.isArray(payload.actions) ? (payload.actions as PendingAction[]) : []).map(
          (a) => a.tool_call_id,
        ),
      )
      return steps.map((st) => (ids.has(st.id) ? { ...st, state: 'waiting' } : st))
    }
    case 'tool_result': {
      const id = text(payload.tool_call_id)
      return steps.map((st) =>
        st.id === id ? { ...st, state: payload.is_error === true ? 'error' : 'done' } : st,
      )
    }
    case 'error':
      return [
        ...steps,
        { id: `error-${event.seq}`, label: 'Erreur', state: 'error', nodeId: null, kind: 'end' },
      ]
    case 'end': {
      const ok = payload.status === 'completed'
      return [
        ...steps.map((st) =>
          st.state === 'running' ? { ...st, state: ok ? 'done' : 'error' } : st,
        ),
        {
          id: 'end',
          label: ok ? 'Terminé' : payload.status === 'cancelled' ? 'Annulé' : 'Échec',
          state: ok ? 'done' : 'error',
          nodeId: null,
          kind: 'end',
        },
      ] as RunStep[]
    }
    default:
      return steps
  }
}

export function reduceEvent(
  s: RunSnapshot,
  event: RunEvent,
  kindOf: KindOf = () => undefined,
): Partial<RunSnapshot> {
  if (event.run_id !== s.runId || event.seq <= s.lastSeq) return {} // replay or stale run
  const payload = record(event.payload)
  const node = event.node_id ?? null
  const next: Partial<RunSnapshot> = {
    lastSeq: event.seq,
    steps: reduceSteps(s.steps, event, kindOf),
  }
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
      steps: [MESSAGE_STEP],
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
    set((s) => reduceEvent(s, event, canvasKind))
  },

  replay: (detail) => {
    let state: RunSnapshot = {
      ...idleRun,
      runId: detail.run_id,
      threadId: detail.thread_id,
      status: 'running',
      trace: [],
      steps: [MESSAGE_STEP],
      messages: [
        { id: `u-${detail.run_id}`, role: 'user', content: detail.message, format: 'text' },
      ],
    }
    for (const event of detail.events) {
      state = { ...state, ...reduceEvent(state, event, canvasKind) }
    }
    set({ ...state, status: detail.status as RunStatus })
  },

  clearPending: () => {
    set((s) => ({
      pending: [],
      status: s.status === 'awaiting_decision' ? 'running' : s.status,
    }))
  },

  newConversation: () => {
    set({ ...idleRun, threadId: null, messages: [], trace: [], steps: [] })
  },
}))
