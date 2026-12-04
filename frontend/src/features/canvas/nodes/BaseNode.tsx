import type { CSSProperties, ReactNode } from 'react'

import { BLOCKS, type BlockType } from '@/lib/blocks'
import { BlockIcon } from '@/lib/icons'

export type NodeStatus = 'idle' | 'running' | 'done' | 'error' | 'awaiting'

const STATUS: Record<NodeStatus, { label: string; dot: string }> = {
  idle: { label: '', dot: 'bg-slate-600' },
  running: { label: 'en cours', dot: 'bg-brand-400 animate-pulse' },
  done: { label: 'terminé', dot: 'bg-emerald-400' },
  error: { label: 'erreur', dot: 'bg-rose-500' },
  awaiting: { label: 'validation attendue', dot: 'bg-amber-400 animate-pulse' },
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

/** Common frame of every block: glass card, glowing icon tile, run status and issue badge. */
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
  const state = STATUS[status]
  return (
    <div
      className={`af-node relative w-64 rounded-2xl border bg-ink-850/90 text-left backdrop-blur-xl ${
        selected ? 'border-white/25' : 'border-white/[0.08]'
      }`}
      style={{ '--accent': info.accent } as CSSProperties}
      aria-label={`${info.label} ${id}${status === 'idle' ? '' : ` — ${state.label}`}`}
      data-status={status}
    >
      {status === 'running' ? <span className="af-node-ring" aria-hidden="true" /> : null}
      <div
        className="absolute inset-x-4 top-0 h-px opacity-80"
        style={{ background: `linear-gradient(90deg, transparent, ${info.accent}, transparent)` }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-3 px-3.5 pt-3.5 pb-3">
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
          style={{
            color: info.accent,
            background: `color-mix(in oklab, ${info.accent} 14%, transparent)`,
            boxShadow: `0 0 0 1px color-mix(in oklab, ${info.accent} 35%, transparent), 0 6px 18px -6px ${info.accent}`,
          }}
        >
          <BlockIcon type={type} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-slate-100">{info.label}</p>
          <p className="truncate text-[11px] text-slate-500">{info.description}</p>
        </div>
        <span className="flex items-center gap-1.5" title={state.label || 'au repos'}>
          <span className={`h-2 w-2 rounded-full ${state.dot}`} />
        </span>
      </div>
      {children ? (
        <div className="space-y-1 border-t border-white/[0.06] px-3.5 py-2.5 text-[11px] text-slate-400">
          {children}
        </div>
      ) : null}
      <div className="flex items-center justify-between border-t border-white/[0.06] px-3.5 py-1.5">
        <code className="font-mono text-[10px] text-slate-600">{id}</code>
        {state.label ? (
          <span className="text-[10px] font-medium" style={{ color: 'var(--accent)' }}>
            {state.label}
          </span>
        ) : null}
      </div>
      {badge.length > 0 ? (
        <span
          role="img"
          aria-label={`${badge.length} problème(s) : ${tooltip}`}
          title={tooltip}
          className={`absolute -top-2.5 -right-2.5 grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[11px] font-bold text-white ring-4 ring-ink-950 ${
            errors.length > 0 ? 'bg-rose-500' : 'bg-amber-500'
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
      <span className="truncate text-right text-slate-300">{children}</span>
    </p>
  )
}

/** A tiny on/off pill used in node bodies. */
export function Flag({ on, label }: { on: boolean | undefined; label: string }) {
  return (
    <span
      className={`af-chip ${
        on
          ? 'border-brand-500/30 bg-brand-500/10 text-brand-300'
          : 'border-white/10 bg-white/[0.03] text-slate-500 line-through decoration-slate-600'
      }`}
    >
      {label}
    </span>
  )
}
