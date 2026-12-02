import { useCallback } from 'react'

import { useValidateWorkflow } from '@/api/queries'
import { useSaveCurrent, type SaveOutcome } from '@/features/workflows/useSaveCurrent'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'

/**
 * "Valider" (F4): the server validates the saved version, so unsaved changes are saved
 * first; issues are then attached to their blocks.
 */
export function useValidateCurrent() {
  const { save, isPending: saving } = useSaveCurrent()
  const validate = useValidateWorkflow()
  const { mutateAsync } = validate
  const setIssues = useIssuesStore((s) => s.setIssues)

  const run = useCallback(async (): Promise<SaveOutcome> => {
    const { dirty, version, workflowId } = useCanvasStore.getState()
    if (dirty || version === null) {
      const saved = await save()
      if (!saved.ok) return saved
    }
    try {
      const result = await mutateAsync(workflowId)
      setIssues(result.issues)
      const errors = result.issues.filter((i) => i.severity === 'error').length
      const warnings = result.issues.length - errors
      if (result.valid) {
        return {
          ok: true,
          message: warnings
            ? `Workflow valide ✓ (${warnings} avertissement(s))`
            : 'Workflow valide ✓',
        }
      }
      return { ok: false, message: `${errors} erreur(s) à corriger avant l'exécution.` }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  }, [save, mutateAsync, setIssues])

  return { validate: run, isPending: saving || validate.isPending }
}
