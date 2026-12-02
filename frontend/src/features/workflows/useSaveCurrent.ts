import { useCallback } from 'react'

import { ApiError } from '@/api/client'
import { useFetchWorkflow, useSaveWorkflow } from '@/api/queries'
import { useCanvasStore } from '@/store/canvasStore'

export type SaveOutcome =
  | { ok: true; message: string }
  /** `message` is null when the user cancelled. */
  | { ok: false; message: string | null }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Save the workflow being edited: POST when never saved, PUT with `If-Match` otherwise.
 * On `409` the user may overwrite the server version.
 */
export function useSaveCurrent() {
  const save = useSaveWorkflow()
  const fetchWorkflow = useFetchWorkflow()
  const { mutateAsync } = save

  const run = useCallback(async (): Promise<SaveOutcome> => {
    const { toWorkflow, version, markSaved } = useCanvasStore.getState()
    const workflow = toWorkflow()
    try {
      const saved = await mutateAsync({ workflow, version })
      markSaved(saved.version)
      return { ok: true, message: 'Workflow enregistré.' }
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) return { ok: false, message: errorText(e) }
      const overwrite = window.confirm(
        `${e.message}\n\nUn workflow « ${workflow.id} » existe déjà ou a changé sur le serveur. ` +
          'Remplacer la version du serveur par celle du canevas ?',
      )
      if (!overwrite) return { ok: false, message: null }
      try {
        const current = await fetchWorkflow(workflow.id)
        const saved = await mutateAsync({ workflow, version: current.version })
        markSaved(saved.version)
        return { ok: true, message: 'Version du serveur remplacée.' }
      } catch (retry) {
        return { ok: false, message: errorText(retry) }
      }
    }
  }, [mutateAsync, fetchWorkflow])

  return { save: run, isPending: save.isPending }
}
