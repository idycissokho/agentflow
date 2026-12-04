import type { ReactNode } from 'react'

import { BLOCKS, type BlockType } from '@/lib/blocks'
import { BlockIcon, Icons } from '@/lib/icons'

export type NodeStatus = 'idle' | 'running' | 'done' | 'error' | 'awaiting'

const STATUS_LABEL: Record<NodeStatus, string> = {
  idle: '',
  running: 'en cours',
  done: 'terminé',
  error: 'erreur',
  awaiting: 'validation attendue',
}

export interface NodeIssue {
  code: string
  message: string
  severity: 'error' | 'warning'
}

interface BaseNodeProps {
  type: BlockType
  id: string
  selected: boolean
  status?: NodeStatus
  issues?: readonly NodeIssue[]
  children?: ReactNode
  handles: ReactNode
}

function StatusMark({ status }: { status: NodeStatus }) {
  if (status === 'done') {
    return (
      <span className="af-pop grid h-5 w-5 place-items-center rounded-full bg-leaf-500 text-white">
        <Icons.check size={12} strokeWidth={2.5} />
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-white">
        <Icons.x size={11} strokeWidth={2.5} />
      </span>
    )
  }
  if (status === 'running') {
    return (
      <span
        className="h-5 w-5 animate-spin rounded-full border-2 border-amber-200 border-t-amber-500"
        aria-hidden="true"
      />
    )
  }
  if (status === 'awaiting') {
    return (
      <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-400 text-white">
        <Icons.shield size={12} strokeWidth={2.4} />
      </span>
    )
  }
  return null
}

/** Common frame of every block (n8n-like card): icon tile, title, body, status. */
export function BaseNode({
  type,
  id,
  selected,
  status = 'idle',
  issues = [],
  children,
  handles,
}: BaseNodeProps) {
  const info = BLOCKS[type]
  const errors = issues.filter((i) => i.severity === 'error')
  const badge = errors.length > 0 ? errors : issues
  const tooltip = badge.map((i) => `${i.code} : ${i.message}`).join('\n')
  return (
    <div
      className={`af-node relative w-64 rounded-lg border-[1.5px] bg-white text-left ${
        selected ? 'border-leaf-500 ring-3 ring-leaf-100' : 'border-mist-300'
      }`}
      aria-label={`${info.label} ${id}${status === 'idle' ? '' : ` — ${STATUS_LABEL[status]}`}`}
      data-status={status}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-leaf-200 bg-leaf-50 text-leaf-600">
          <BlockIcon type={type} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-slate-900">{info.label}</p>
          <p
            className={`truncate text-[11px] ${
              status === 'running' || status === 'awaiting'
                ? 'font-medium text-amber-600'
                : status === 'done'
                  ? 'font-medium text-leaf-600'
                  : status === 'error'
                    ? 'font-medium text-rose-600'
                    : 'text-slate-500'
            }`}
          >
            {status === 'idle' ? info.description : STATUS_LABEL[status]}
          </p>
        </div>
        <StatusMark status={status} />
      </div>
      {children ? (
        <div className="space-y-1 border-t border-mist-200 bg-mist-50/60 px-3 py-2 text-[11px] text-slate-600">
          {children}
        </div>
      ) : null}
      {status === 'running' ? (
        <>
          <span className="af-node-ring" aria-hidden="true" />
          <span className="af-progress" aria-hidden="true" />
        </>
      ) : null}
      {badge.length > 0 ? (
        <span
          role="img"
          aria-label={`${badge.length} problème(s) : ${tooltip}`}
          title={tooltip}
          className={`absolute -top-2 -right-2 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white ${
            errors.length > 0 ? 'bg-rose-600' : 'bg-slate-500'
          }`}
        >
          {badge.length}
        </span>
      ) : null}
      {handles}
    </div>
  )
}

/** One "label · value" line inside a node body. */
export function NodeRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="flex items-center justify-between gap-2">
      <span className="text-slate-500">{label}</span>
      <span className="truncate text-right font-medium text-slate-800">{children}</span>
    </p>
  )
}

/** A small on/off pill used in node bodies. */
export function Flag({ on, label }: { on: boolean | undefined; label: string }) {
  return (
    <span
      className={`af-chip ${
        on
          ? 'border-leaf-200 bg-leaf-50 text-leaf-700'
          : 'border-mist-200 bg-white text-slate-400 line-through'
      }`}
    >
      {label}
    </span>
  )
}
