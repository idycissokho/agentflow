import { useEffect, useRef } from 'react'

import { Icons } from '@/lib/icons'
import { useRunStore, type RunStatus, type StepState } from '@/store/runStore'

const HEADLINE: Partial<Record<RunStatus, { text: string; tone: string }>> = {
  starting: { text: 'Démarrage…', tone: 'text-amber-600' },
  running: { text: "L'agent travaille", tone: 'text-amber-600' },
  awaiting_decision: { text: 'Validation demandée', tone: 'text-amber-600' },
  completed: { text: 'Exécution terminée', tone: 'text-leaf-700' },
  failed: { text: 'Exécution en échec', tone: 'text-rose-600' },
  cancelled: { text: 'Exécution annulée', tone: 'text-slate-500' },
}

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case 'running':
      return (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-200 border-t-amber-500" />
      )
    case 'waiting':
      return (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-amber-400 text-white">
          <Icons.shield size={10} strokeWidth={2.6} />
        </span>
      )
    case 'done':
      return (
        <span className="af-pop grid h-4 w-4 place-items-center rounded-full bg-leaf-500 text-white">
          <Icons.check size={10} strokeWidth={3} />
        </span>
      )
    case 'error':
      return (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-rose-600 text-white">
          <Icons.x size={9} strokeWidth={3} />
        </span>
      )
    case 'queued':
      return <span className="h-3.5 w-3.5 rounded-full border-2 border-mist-300" />
  }
}

const CHIP: Record<StepState, string> = {
  running: 'border-amber-300 bg-amber-50 text-amber-800',
  waiting: 'border-amber-300 bg-amber-50 text-amber-800',
  done: 'border-mist-200 bg-white text-slate-700',
  error: 'border-rose-200 bg-rose-50 text-rose-700',
  queued: 'border-dashed border-mist-300 bg-white text-slate-500',
}

/** Processing chain under the canvas: what the agent did, and what it is doing now. */
export function RunTimeline() {
  const steps = useRunStore((s) => s.steps)
  const status = useRunStore((s) => s.status)
  const list = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const el = list.current
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' })
  }, [steps])

  if (status === 'idle' || steps.length === 0) return null
  const headline = HEADLINE[status]

  return (
    <section
      aria-label="Chaîne de traitement"
      className="pointer-events-auto absolute right-[13.5rem] bottom-4 left-14 z-10 flex animate-fade-up items-center gap-3 rounded-lg border border-mist-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur"
    >
      <p
        className={`flex shrink-0 items-center gap-2 border-r border-mist-200 pr-3 text-xs font-semibold ${headline?.tone ?? ''}`}
        aria-live="polite"
      >
        {status === 'running' || status === 'starting' ? (
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
          </span>
        ) : null}
        {headline?.text}
      </p>
      <ol ref={list} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {steps.map((step, index) => (
          <li key={step.id} className="flex shrink-0 animate-fade-up items-center gap-1.5">
            {index > 0 ? <span className="text-mist-300">›</span> : null}
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${CHIP[step.state]}`}
              data-state={step.state}
            >
              <StepIcon state={step.state} />
              {step.label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
