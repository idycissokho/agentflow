import { useState } from 'react'

import { useDecide } from '@/api/queries'
import { Icons } from '@/lib/icons'
import { useRunStore, type PendingAction } from '@/store/runStore'

interface Choice {
  approve: boolean
  comment: string
}

function CellsTable({ cells }: { cells: Record<string, unknown> }) {
  const entries = Object.entries(cells)
  return (
    <div className="max-h-56 overflow-auto rounded-lg border border-mist-200 bg-mist-50">
      <table className="w-full text-xs">
        <caption className="sr-only">Cellules qui seront écrites</caption>
        <thead className="sticky top-0 bg-mist-50 text-slate-700">
          <tr>
            <th scope="col" className="px-2 py-1 text-left">
              Cellule
            </th>
            <th scope="col" className="px-2 py-1 text-left">
              Nouvelle valeur
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([cell, value]) => (
            <tr key={cell} className="border-t border-mist-200">
              <td className="px-2 py-1 font-mono text-leaf-600">{cell}</td>
              <td className="px-2 py-1 text-leaf-700">
                {value === null ? (
                  <em>(effacée)</em>
                ) : typeof value === 'string' ? (
                  value
                ) : (
                  JSON.stringify(value)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ActionDetails({ action }: { action: PendingAction }) {
  const { cellules, ...others } = action.args
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-700">{action.description}</p>
      {Object.keys(others).length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-xs">
          {Object.entries(others).map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="font-semibold text-slate-600">{key}</dt>
              <dd className="font-mono break-all text-slate-800">
                {typeof value === 'string' ? value : JSON.stringify(value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {typeof cellules === 'object' && cellules !== null ? (
        <CellsTable cells={cellules as Record<string, unknown>} />
      ) : null}
    </div>
  )
}

/** Human validation before any write (F7): approve or refuse each pending action. */
export function ReviewDialog() {
  const runId = useRunStore((s) => s.runId)
  const pending = useRunStore((s) => s.pending)
  if (!runId || pending.length === 0) return null
  // A new batch remounts the form, which resets the choices.
  return (
    <ReviewForm
      key={pending.map((a) => a.tool_call_id).join('|')}
      runId={runId}
      pending={pending}
    />
  )
}

function ReviewForm({ runId, pending }: { runId: string; pending: PendingAction[] }) {
  const clearPending = useRunStore((s) => s.clearPending)
  const decide = useDecide()
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(pending.map((a) => [a.tool_call_id, { approve: true, comment: '' }])),
  )
  const set = (id: string, change: Partial<Choice>) => {
    setChoices((c) => ({ ...c, [id]: { approve: true, comment: '', ...c[id], ...change } }))
  }

  const submit = (override?: boolean) => {
    const decisions = pending.map((a) => {
      const choice = choices[a.tool_call_id] ?? { approve: true, comment: '' }
      const approve = override ?? choice.approve
      return {
        tool_call_id: a.tool_call_id,
        approve,
        comment: !approve && choice.comment.trim() ? choice.comment.trim() : null,
      }
    })
    decide.mutate({ runId, decisions }, { onSuccess: clearPending })
  }

  return (
    <div className="fixed inset-0 z-50 flex animate-fade-up items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-title"
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-mist-300 bg-white shadow-sm"
      >
        <header className="relative border-b border-mist-200 bg-gradient-to-r from-leaf-50 via-white to-transparent px-5 py-4">
          <h2 id="review-title" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-leaf-100 text-leaf-700">
              <Icons.shield size={14} />
            </span>
            Validation requise — {pending.length} écriture(s)
          </h2>
          <p className="text-xs text-slate-600">
            L'agent est en pause. Rien n'est écrit tant que vous n'avez pas approuvé.
          </p>
        </header>
        <ol className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {pending.map((action, index) => {
            const choice = choices[action.tool_call_id] ?? { approve: true, comment: '' }
            const name = `decision-${action.tool_call_id}`
            return (
              <li
                key={action.tool_call_id}
                className="space-y-3 rounded-xl border border-mist-200 bg-mist-50 p-4"
              >
                <p className="text-sm font-semibold text-slate-900">
                  {index + 1}. <code>{action.tool}</code>
                </p>
                <ActionDetails action={action} />
                <fieldset className="flex flex-wrap items-center gap-4 text-sm">
                  <legend className="sr-only">Décision pour {action.tool}</legend>
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      className="accent-green-600"
                      type="radio"
                      name={name}
                      checked={choice.approve}
                      onChange={() => {
                        set(action.tool_call_id, { approve: true })
                      }}
                    />
                    Approuver
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      className="accent-green-600"
                      type="radio"
                      name={name}
                      checked={!choice.approve}
                      onChange={() => {
                        set(action.tool_call_id, { approve: false })
                      }}
                    />
                    Refuser
                  </label>
                  {!choice.approve ? (
                    <input
                      aria-label={`Motif du refus de ${action.tool}`}
                      placeholder="Motif (transmis à l'agent)"
                      value={choice.comment}
                      onChange={(e) => {
                        set(action.tool_call_id, { comment: e.target.value })
                      }}
                      className="af-input flex-1 !py-1.5"
                    />
                  ) : null}
                </fieldset>
              </li>
            )
          })}
        </ol>
        <footer className="flex items-center justify-end gap-2 border-t border-mist-200 bg-mist-50 px-5 py-3.5">
          {decide.isError ? (
            <p role="alert" className="mr-auto text-sm text-rose-700">
              {decide.error.message}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              submit(false)
            }}
            disabled={decide.isPending}
            className="af-btn hover:border-rose-300 hover:text-rose-700"
          >
            Tout refuser
          </button>
          <button
            autoFocus
            type="button"
            onClick={() => {
              submit()
            }}
            disabled={decide.isPending}
            className="af-btn-primary"
          >
            {decide.isPending ? 'Envoi…' : 'Envoyer les décisions'}
          </button>
        </footer>
      </div>
    </div>
  )
}
