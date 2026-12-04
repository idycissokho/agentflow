import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'

import { useFetchWorkflow, useWorkflows } from '@/api/queries'
import { useValidateCurrent } from '@/features/canvas/useValidateCurrent'
import { Icons } from '@/lib/icons'
import { parseWorkflowFile } from '@/lib/workflowIO'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore } from '@/store/runStore'

import { useSaveCurrent, type SaveOutcome } from './useSaveCurrent'

type Notice = { kind: 'info' | 'error'; text: string } | null

function confirmDiscard(): boolean {
  return (
    !useCanvasStore.getState().dirty ||
    window.confirm('Des modifications ne sont pas enregistrées. Continuer quand même ?')
  )
}

/** New / open / save / import / export of the workflow being edited (F5, F8). */
export function WorkflowToolbar() {
  const name = useCanvasStore((s) => s.name)
  const dirty = useCanvasStore((s) => s.dirty)
  const version = useCanvasStore((s) => s.version)
  const workflowId = useCanvasStore((s) => s.workflowId)
  const { setName, load, reset } = useCanvasStore.getState()
  const clearIssuesStore = useIssuesStore((s) => s.clear)
  const newConversation = useRunStore((s) => s.newConversation)
  const clearIssues = () => {
    clearIssuesStore()
    newConversation()
  }
  const workflows = useWorkflows()
  const fetchWorkflow = useFetchWorkflow()
  const { save, isPending: saving } = useSaveCurrent()
  const { validate, isPending: validating } = useValidateCurrent()
  const fileInput = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<Notice>(null)

  // Success notices fade away by themselves; errors stay until closed.
  useEffect(() => {
    if (notice?.kind !== 'info') return
    const timer = window.setTimeout(() => {
      setNotice(null)
    }, 5000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [notice])

  const open = async (id: string) => {
    if (!id || !confirmDiscard()) return
    try {
      const loaded = await fetchWorkflow(id)
      load(loaded.workflow, loaded.version)
      clearIssues()
      setNotice({ kind: 'info', text: `Workflow « ${loaded.workflow.name} » chargé.` })
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const report = (outcome: SaveOutcome) => {
    if (outcome.message !== null) {
      setNotice({ kind: outcome.ok ? 'info' : 'error', text: outcome.message })
    }
  }

  const onSave = async () => {
    report(await save())
  }

  const onValidate = async () => {
    report(await validate())
  }

  const onExport = () => {
    const workflow = useCanvasStore.getState().toWorkflow()
    const blob = new Blob([JSON.stringify(workflow, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${workflow.id}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !confirmDiscard()) return
    try {
      const workflow = parseWorkflowFile(await file.text())
      load(workflow, null)
      clearIssues()
      setNotice({
        kind: 'info',
        text: `« ${workflow.name} » importé : enregistrez-le pour l'exécuter.`,
      })
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] py-1 pr-2 pl-3">
        <label className="sr-only" htmlFor="workflow-name">
          Nom du workflow
        </label>
        <input
          id="workflow-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
          }}
          className="w-52 bg-transparent text-sm font-medium text-slate-100 focus:outline-none"
        />
        <span
          aria-live="polite"
          className={`af-chip ${
            dirty
              ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
              : version === null
                ? 'border-white/10 bg-white/[0.03] text-slate-400'
                : 'border-brand-500/30 bg-brand-500/10 text-brand-300'
          }`}
        >
          {dirty ? '● modifié' : version === null ? 'non enregistré' : `v${version}`}
        </span>
      </div>
      <label className="sr-only" htmlFor="workflow-open">
        Ouvrir un workflow
      </label>
      <select
        id="workflow-open"
        value=""
        onChange={(e) => void open(e.target.value)}
        className="af-btn w-36 cursor-pointer appearance-none truncate bg-ink-850 pr-3"
      >
        <option value="">Ouvrir…</option>
        {(workflows.data ?? []).map((w) => (
          <option key={w.id} value={w.id} disabled={w.id === workflowId}>
            {w.name} ({w.id})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="af-btn"
        onClick={() => {
          if (confirmDiscard()) {
            reset()
            clearIssues()
            setNotice(null)
          }
        }}
      >
        <Icons.plus size={15} />
        Nouveau
      </button>
      <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.03]">
        <button
          type="button"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-slate-300 transition hover:text-white"
          onClick={() => fileInput.current?.click()}
        >
          <Icons.upload size={15} />
          Importer
        </button>
        <span className="h-4 w-px bg-white/10" aria-hidden="true" />
        <button
          type="button"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-slate-300 transition hover:text-white"
          onClick={onExport}
        >
          <Icons.download size={15} />
          Exporter
        </button>
      </div>
      <button
        type="button"
        className="af-btn"
        onClick={() => void onValidate()}
        disabled={validating}
      >
        <Icons.shield size={15} className="text-cyan-300" />
        {validating ? 'Validation…' : 'Valider'}
      </button>
      <button
        type="button"
        className="af-btn-primary"
        onClick={() => void onSave()}
        disabled={saving}
      >
        <Icons.save size={15} />
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Fichier de workflow à importer"
        onChange={(e) => void onImport(e)}
      />
      {notice
        ? createPortal(
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`af-card fixed right-[27.5rem] bottom-6 z-40 flex max-w-sm animate-fade-up items-start gap-2.5 bg-ink-850/95 px-3.5 py-3 text-sm ${
                notice.kind === 'error' ? 'text-rose-200' : 'text-slate-200'
              }`}
            >
              <span
                className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                  notice.kind === 'error'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-brand-500/20 text-brand-300'
                }`}
              >
                {notice.kind === 'error' ? <Icons.alert size={12} /> : <Icons.check size={12} />}
              </span>
              <span className="flex-1">{notice.text}</span>
              <button
                type="button"
                aria-label="Fermer la notification"
                className="text-slate-500 hover:text-slate-200"
                onClick={() => {
                  setNotice(null)
                }}
              >
                <Icons.x size={14} />
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
