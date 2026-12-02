import { useRef, useState, type ChangeEvent } from 'react'

import { useFetchWorkflow, useWorkflows } from '@/api/queries'
import { useValidateCurrent } from '@/features/canvas/useValidateCurrent'
import { parseWorkflowFile } from '@/lib/workflowIO'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore } from '@/store/runStore'

import { useSaveCurrent, type SaveOutcome } from './useSaveCurrent'

type Notice = { kind: 'info' | 'error'; text: string } | null

const buttonClass =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 focus:ring-2 focus:ring-indigo-400 focus:outline-none disabled:opacity-50'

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
      <label className="sr-only" htmlFor="workflow-name">
        Nom du workflow
      </label>
      <input
        id="workflow-name"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
        }}
        className="w-56 rounded-md border border-slate-300 px-2 py-1.5 text-sm font-medium"
      />
      <span className="text-xs text-slate-500" aria-live="polite">
        {dirty ? '● modifié' : version === null ? 'non enregistré' : `v${version}`}
      </span>
      <label className="sr-only" htmlFor="workflow-open">
        Ouvrir un workflow
      </label>
      <select
        id="workflow-open"
        value=""
        onChange={(e) => void open(e.target.value)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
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
        className={buttonClass}
        onClick={() => {
          if (confirmDiscard()) {
            reset()
            clearIssues()
            setNotice(null)
          }
        }}
      >
        Nouveau
      </button>
      <button
        type="button"
        className={`${buttonClass} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`}
        onClick={() => void onSave()}
        disabled={saving}
      >
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
      <button
        type="button"
        className={buttonClass}
        onClick={() => void onValidate()}
        disabled={validating}
      >
        {validating ? 'Validation…' : 'Valider'}
      </button>
      <button type="button" className={buttonClass} onClick={onExport}>
        Exporter
      </button>
      <button type="button" className={buttonClass} onClick={() => fileInput.current?.click()}>
        Importer
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Fichier de workflow à importer"
        onChange={(e) => void onImport(e)}
      />
      {notice ? (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`text-sm ${notice.kind === 'error' ? 'text-rose-700' : 'text-emerald-700'}`}
        >
          {notice.text}
        </p>
      ) : null}
    </div>
  )
}
