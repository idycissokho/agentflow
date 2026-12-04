import { Icons } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'
import { useUiStore } from '@/store/uiStore'

import { useSendMessage } from './useSendMessage'

/**
 * Header "Exécuter" button: opens the execution panel; if a request is already typed,
 * starts the agent with it, otherwise puts the cursor in the message box.
 */
export function RunButton() {
  const { send, busy } = useSendMessage()
  const status = useRunStore((s) => s.status)
  const hasAgent = useCanvasStore((s) => s.nodes.some((n) => n.type === 'agent'))
  const openRunPanel = useUiStore((s) => s.openRunPanel)

  const run = () => {
    const { draft, setDraft } = useUiStore.getState()
    openRunPanel()
    if (draft.trim()) {
      setDraft('')
      void send(draft)
    }
  }

  const label = status === 'awaiting_decision' ? 'Validation…' : busy ? 'Exécution…' : 'Exécuter'

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy || !hasAgent}
      title={
        hasAgent
          ? "Lancer l'agent avec la demande saisie dans l'onglet Exécution"
          : 'Ajoutez un bloc Agent pour pouvoir exécuter'
      }
      className="af-btn-primary min-w-28 justify-center"
    >
      {busy ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
      ) : (
        <Icons.play size={14} />
      )}
      {label}
    </button>
  )
}
