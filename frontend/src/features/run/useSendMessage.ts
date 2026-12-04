import { useCallback } from 'react'

import { ApiError } from '@/api/client'
import { useStartRun } from '@/api/queries'
import { useSaveCurrent } from '@/features/workflows/useSaveCurrent'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore, type RunStatus } from '@/store/runStore'

export const BUSY: readonly RunStatus[] = ['starting', 'running', 'awaiting_decision']

/**
 * Start a run with a message (F6): saves pending changes first, then POST /runs.
 * Blocking validation issues are shown on the canvas blocks.
 */
export function useSendMessage() {
  const status = useRunStore((s) => s.status)
  const setIssues = useIssuesStore((s) => s.setIssues)
  const { save } = useSaveCurrent()
  const { mutateAsync } = useStartRun()
  const busy = BUSY.includes(status)

  const send = useCallback(
    async (text: string) => {
      const message = text.trim()
      const run = useRunStore.getState()
      if (!message || BUSY.includes(run.status)) return
      run.begin(message)
      const canvas = useCanvasStore.getState()
      if (canvas.dirty || canvas.version === null) {
        const saved = await save()
        if (!saved.ok) {
          run.fail(saved.message ?? 'Enregistrement annulé.')
          return
        }
      }
      const memory = (
        canvas.nodes.find((n) => n.type === 'agent')?.data as { memory?: boolean } | undefined
      )?.memory
      try {
        const created = await mutateAsync({
          workflowId: canvas.workflowId,
          message,
          threadId: memory === false ? null : run.threadId,
        })
        useRunStore.getState().attach(created.run_id, created.thread_id)
      } catch (e) {
        if (e instanceof ApiError && e.issues.length > 0) {
          setIssues(e.issues)
          run.fail('Workflow invalide : corrigez les blocs signalés sur le canevas.')
        } else {
          run.fail(e instanceof Error ? e.message : String(e))
        }
      }
    },
    [save, mutateAsync, setIssues],
  )

  return { send, busy }
}
