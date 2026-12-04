import { useRunStore, type TraceEntry } from '@/store/runStore'

const json = (value: unknown) => JSON.stringify(value, null, 2)

function icon(entry: TraceEntry) {
  if (entry.result === null) return '…'
  return entry.isError ? '✗' : '✓'
}

/** Every tool call of the run: arguments, result, duration (F6, NF3). */
export function TracePanel({ entries }: { entries?: readonly TraceEntry[] }) {
  const live = useRunStore((s) => s.trace)
  const trace = entries ?? live
  if (trace.length === 0) {
    return <p className="text-xs text-slate-500">Aucun appel d'outil pour l'instant.</p>
  }
  return (
    <ol className="space-y-1" aria-label="Trace des appels d'outils">
      {trace.map((entry) => (
        <li key={entry.toolCallId}>
          <details className="rounded-md border border-white/[0.08] bg-white/[0.04] text-xs">
            <summary
              className={`cursor-pointer px-2 py-1.5 ${entry.isError ? 'text-rose-300' : 'text-slate-100'}`}
            >
              <span aria-hidden="true" className="mr-1 font-bold">
                {icon(entry)}
              </span>
              <code>{entry.tool}</code>
              <span className="text-slate-500"> · {entry.nodeId ?? 'agent'}</span>
              {entry.durationMs !== null ? (
                <span className="float-right text-slate-500">{entry.durationMs} ms</span>
              ) : null}
            </summary>
            <div className="space-y-1 border-t border-white/[0.05] p-2">
              <p className="font-semibold">Arguments</p>
              <pre className="max-h-40 overflow-auto rounded bg-white/[0.03] p-1">
                {json(entry.args)}
              </pre>
              <p className="font-semibold">Résultat</p>
              <pre className="max-h-48 overflow-auto rounded bg-white/[0.03] p-1 whitespace-pre-wrap">
                {entry.result ?? 'en cours…'}
              </pre>
            </div>
          </details>
        </li>
      ))}
    </ol>
  )
}
