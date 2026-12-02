import type { ReactNode } from 'react'

import { BLOCKS, type BlockType } from '@/lib/blocks'

export type NodeStatus = 'idle' | 'running' | 'done' | 'error' | 'awaiting'

const STATUS_RING: Record<NodeStatus, string> = {
  idle: 'border-slate-300',
  running: 'border-sky-500 ring-4 ring-sky-200 animate-pulse',
  done: 'border-emerald-500',
  error: 'border-rose-500',
  awaiting: 'border-amber-500 ring-4 ring-amber-200',
}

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

/** Common frame of every block: title, icon, run status and validation badge. */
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
      className={`relative w-56 rounded-lg border-2 bg-white text-left shadow-sm transition ${
        STATUS_RING[status]
      } ${selected ? 'outline outline-2 outline-offset-2 outline-indigo-500' : ''}`}
      aria-label={`${info.label} ${id}${status === 'idle' ? '' : ` — ${STATUS_LABEL[status]}`}`}
      data-status={status}
    >
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <span aria-hidden="true">{info.icon}</span>
        <span className="text-sm font-semibold">{info.label}</span>
        <span className="ml-auto font-mono text-[10px] text-slate-400">{id}</span>
      </div>
      {children ? (
        <div className="space-y-0.5 px-3 py-2 text-xs text-slate-600">{children}</div>
      ) : null}
      {badge.length > 0 ? (
        <span
          role="img"
          aria-label={`${badge.length} problème(s) : ${tooltip}`}
          title={tooltip}
          className={`absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white ${
            errors.length > 0 ? 'bg-rose-600' : 'bg-amber-500'
          }`}
        >
          {badge.length}
        </span>
      ) : null}
      {handles}
    </div>
  )
}
